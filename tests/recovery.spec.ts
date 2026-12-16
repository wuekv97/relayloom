import { expect, test } from "@playwright/test";
import { type Deployment, loomAbi } from "@relayloom/sdk";
import { createPublicClient, type Hex, http } from "viem";

for (const retry of [false, true]) {
  test(
    "Post-signature interruption, reload and " + (retry ? "same-nonce retry" : "nonce cancellation"),
    async ({ page }) => {
      const rpc = "http://127.0.0.1:" + (process.env.VITE_ANVIL_PORT ?? 8546);
      const client = createPublicClient({ transport: http(rpc) });
      const d: Deployment = await (await page.request.get("/deployment.json")).json();
      expect(await client.getChainId()).toBe(31338);
      expect(d.chainId).toBe(31338);
      const contract = { address: d.loom, abi: loomAbi } as const;
      const b = (name: string) => page.getByRole("button", { name, exact: true });
      const open = async () => {
        await page.goto("/");
        await page.locator("footer").waitFor();
        await b("Connect wallet").click();
        await b("Use local wallet").click();
        await b("New automation").click();
      };
      await open();
      await page.getByLabel("Recipient 1").fill("0x0000000000000000000000000000000000002345");
      await page.getByLabel("Amount · dUSD").fill("1");
      await page.getByLabel("Total limit").fill("5");
      await page.getByLabel("Start delay").fill("7200");
      await b("Review permission").click();
      const id = (await page.getByText(/^ID · /).innerText()).split(" · ")[1] as Hex;
      const nonce = BigInt(
        await page.getByText("Nonce", { exact: true }).locator("..").locator("dd").innerText(),
      );
      let signed = false;
      await page.route(rpc + "/**", async (route) => {
        const body = route.request().postDataJSON();
        if (body.method === "eth_signTypedData_v4") signed = true;
        if (body.method === "eth_sendTransaction" || body.method === "wallet_sendTransaction") {
          await route.fulfill({
            json: {
              jsonrpc: "2.0",
              id: body.id,
              error: { code: 4001, message: "Test rejected activation" },
            },
          });
        } else await route.continue();
      });
      await b("Sign & activate").click();
      await expect(page.getByText(/Unresolved authorization/)).toBeVisible();
      expect(signed).toBe(true);
      expect(
        await client.readContract({ ...contract, functionName: "used", args: [d.owner, nonce] }),
      ).toBe(false);
      await page.unroute(rpc + "/**");
      await open();
      await expect(page.getByRole("dialog")).toContainText(id);
      await b(retry ? "Retry same rule" : "Invalidate nonce").click();
      await expect(page.getByText("Transaction confirmed")).toBeVisible();
      expect(
        await client.readContract({ ...contract, functionName: "used", args: [d.owner, nonce] }),
      ).toBe(true);
      const ids = await client.readContract({ ...contract, functionName: "ids", args: [d.owner] });
      expect(ids.includes(id)).toBe(retry);
      if (retry) {
        await b("Close").click();
        await page.getByRole("navigation").getByText("Automations").click();
        await page.getByRole("searchbox").fill(id);
        await page.locator("button.rule").click();
        await b("Revoke permanently").click();
        await expect(page.getByText("Transaction confirmed")).toBeVisible();
      }
    },
  );
}
