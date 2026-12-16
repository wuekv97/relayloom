// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {InvariantScope} from "./InvariantScope.sol";
import {Fixture, Vm} from "./Loom.t.sol";
import {Loom} from "../src/Loom.sol";
import {DemoUSD} from "../src/DemoUSD.sol";

/// @dev A closed world with two funded vaults, four actions and a random time step.
///      Every handler call must succeed, including calls in a terminal state.
contract Actions {
    Vm private constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    Loom private immutable loom;
    DemoUSD private immutable token;
    address private immutable owner;
    bytes32 private immutable id;
    uint256 public timesPaid;
    uint256 public lastPayment;
    bool public cancelled;

    constructor(Loom vault, DemoUSD currency, address account, bytes32 digest) {
        loom = vault;
        token = currency;
        owner = account;
        id = digest;
        currency.faucet(1000);
        currency.approve(address(vault), type(uint256).max);
        vault.createVault();
        vault.deposit(100);
    }

    function moveFunds(bool other, bool withdraw, uint256 seed) external {
        address who = other ? address(this) : owner;
        (, uint256 balance) = loom.vaults(who);
        uint256 available = withdraw ? balance : token.balanceOf(who);
        if (available == 0) return;
        uint256 amount = 1 + seed % available;
        vm.startPrank(who);
        if (withdraw) {
            loom.withdraw(amount);
        } else {
            token.approve(address(loom), amount);
            loom.deposit(amount);
        }
        vm.stopPrank();
    }

    function pay(uint8 skip) external {
        vm.warp(block.timestamp + uint256(skip) % 40);
        (uint256 nextRun,,) = loom.status(id);
        (, uint256 balance) = loom.vaults(owner);
        if (cancelled || nextRun == 0 || block.timestamp < nextRun || balance < 25 || block.timestamp > 2000) return;
        loom.execute(id, nextRun);
        require(lastPayment == 0 || lastPayment + 10 <= block.timestamp);
        ++timesPaid;
        lastPayment = block.timestamp;
    }

    function revoke(uint8 roll) external {
        if (roll % 8 != 0 || cancelled) return;
        vm.prank(owner);
        loom.revoke(id);
        cancelled = true;
    }

    function tryReplay() external {
        if (lastPayment == 0 && !cancelled) return;
        (bool ok,) = address(loom).call(abi.encodeCall(Loom.execute, (id, 1000)));
        require(!ok);
    }
}

contract Invariants is Fixture, InvariantScope {
    Actions private actions;
    bytes32 private id;

    function setUp() public override {
        super.setUp();
        Loom.Permission memory p = rule();
        p.limit = 200;
        p.executor = address(0);
        id = activate(p);
        actions = new Actions(loom, token, owner, id);
        vm.deal(owner, 100 ether);
    }

    // A designated funded caller keeps fork runs offline after the first account lookup.
    function targetSenders() external view returns (address[] memory senders) {
        senders = new address[](1);
        senders[0] = owner;
    }

    function targetContracts() external view override returns (address[] memory targets) {
        targets = new address[](1);
        targets[0] = address(actions);
    }

    function invariant_ExactCustodyAndIsolatedOwnership() public view {
        (, uint256 balance) = loom.vaults(owner);
        (, uint256 other) = loom.vaults(address(actions));
        require(token.balanceOf(address(loom)) == balance + other);
        require(other + token.balanceOf(address(actions)) == 1000);
        (uint256 nextRun, uint256 spent, bool revoked) = loom.status(id);
        require(balance + token.balanceOf(owner) + spent == 1000);
        require(revoked == actions.cancelled() && spent <= 200 && spent == actions.timesPaid() * 25);
        require(spent == token.balanceOf(PAYEE) + token.balanceOf(address(0xDADA)));
        if (nextRun != 0) require(nextRun > actions.lastPayment());
    }
}
