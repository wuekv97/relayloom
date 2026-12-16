// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC1271} from "@openzeppelin/contracts/interfaces/IERC1271.sol";
import {Loom} from "../src/Loom.sol";
import {DemoUSD} from "../src/DemoUSD.sol";

interface Vm {
    function deal(address who, uint256 amount) external;
    function addr(uint256 privateKey) external returns (address);
    function sign(uint256 privateKey, bytes32 digest) external returns (uint8, bytes32, bytes32);
    function chainId(uint256 id) external;
    function prank(address sender) external;
    function startPrank(address sender) external;
    function stopPrank() external;
    function warp(uint256 time) external;
    function expectRevert(bytes4 selector) external;
}

contract ContractOwner is IERC1271 {
    bytes32 public accepted;

    function approveDigest(bytes32 digest) external {
        accepted = digest;
    }

    function isValidSignature(bytes32 digest, bytes calldata) external view returns (bytes4) {
        return digest == accepted ? IERC1271.isValidSignature.selector : bytes4(0);
    }
}

contract TestToken is ERC20 {
    enum Behavior {
        Exact,
        Tax,
        Block,
        Callback
    }

    Behavior private behavior;
    address private target;

    error Frozen();

    constructor() ERC20("Test", "T") {
        _mint(msg.sender, 100);
    }

    function configure(Behavior b, address account) external {
        target = account;
        behavior = b;
    }

    function _update(address from, address to, uint256 value) internal override {
        if (behavior == Behavior.Block && to == target) revert Frozen();
        if (behavior == Behavior.Callback) {
            (bool ok, bytes memory reason) = target.call(abi.encodeCall(Loom.withdraw, (1)));
            require(!ok && keccak256(reason) == keccak256(abi.encodeWithSignature("ReentrancyGuardReentrantCall()")));
        }
        super._update(from, to, behavior == Behavior.Tax ? value - 1 : value);
    }
}

abstract contract Fixture {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 internal constant OWNER_KEY = uint256(keccak256("relayloom isolated owner fixture"));
    address internal constant WORKER = address(0xBEEF);
    address internal constant PAYEE = address(0xCAFE);
    address internal owner;
    Loom internal loom;
    DemoUSD internal token;

    function setUp() public virtual {
        vm.warp(1000);
        owner = vm.addr(OWNER_KEY);
        token = new DemoUSD();
        loom = new Loom(token);
        vm.startPrank(owner);
        token.faucet(1000);
        token.approve(address(loom), 1000);
        loom.createVault();
        loom.deposit(500);
        vm.stopPrank();
    }

    function rule() internal view returns (Loom.Permission memory p) {
        p.owner = owner;
        p.executor = WORKER;
        p.token = address(token);
        p.recipients = new address[](2);
        p.recipients[0] = PAYEE;
        p.recipients[1] = address(0xDADA);
        p.amounts = new uint256[](2);
        p.amounts[0] = 15;
        p.amounts[1] = 10;
        p.limit = 51;
        p.start = 1000;
        p.end = 2000;
        p.interval = 10;
    }

    function sign(Loom.Permission memory p) internal returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(OWNER_KEY, loom.digest(p));
        return abi.encodePacked(r, s, v);
    }

    function activate(Loom.Permission memory p) internal returns (bytes32) {
        return loom.activate(p, sign(p));
    }

    function run(bytes32 id, uint256 slot) internal {
        vm.prank(WORKER);
        loom.execute(id, slot);
    }

    function expectFailure(bytes32 id, uint256 slot, bytes4 error) internal {
        vm.expectRevert(error);
        run(id, slot);
    }
}

contract VaultTest is Fixture {
    function testRejectInvalidToken() public {
        vm.expectRevert(Loom.InvalidToken.selector);
        new Loom(IERC20(owner));
    }

    function testVaultIsolationAndBounds() public {
        require(token.decimals() == 6);
        vm.expectRevert(Loom.MissingVault.selector);
        loom.deposit(1);
        vm.expectRevert(Loom.InsufficientFunds.selector);
        loom.withdraw(1);
        vm.startPrank(owner);
        vm.expectRevert(Loom.VaultExists.selector);
        loom.createVault();
        vm.expectRevert(Loom.InvalidAmount.selector);
        loom.deposit(0);
        vm.expectRevert(Loom.InvalidAmount.selector);
        loom.withdraw(0);
        vm.expectRevert(Loom.InsufficientFunds.selector);
        loom.withdraw(501);
        loom.withdraw(500);
        require(token.balanceOf(owner) == 1000);
        vm.stopPrank();
    }

    function testNoShortCreditOrReentrantWithdraw() public {
        TestToken asset = new TestToken();
        Loom pool = new Loom(asset);
        pool.createVault();
        asset.approve(address(pool), 100);
        asset.configure(TestToken.Behavior.Tax, address(0));
        vm.expectRevert(Loom.InexactDeposit.selector);
        pool.deposit(100);
        require(asset.balanceOf(address(pool)) == 0);
        asset.configure(TestToken.Behavior.Callback, address(pool));
        pool.deposit(100);
        pool.withdraw(100);
        require(asset.balanceOf(address(this)) == 100);
    }

    function testBatchIsAtomicWhenSecondPaymentFails() public {
        TestToken asset = new TestToken();
        loom = new Loom(asset);
        require(asset.transfer(owner, 100));
        vm.startPrank(owner);
        asset.approve(address(loom), 100);
        loom.createVault();
        loom.deposit(100);
        vm.stopPrank();
        Loom.Permission memory p = rule();
        p.token = address(asset);
        bytes32 id = activate(p);
        asset.configure(TestToken.Behavior.Block, p.recipients[1]);
        expectFailure(id, 1000, TestToken.Frozen.selector);
        (, uint256 balance) = loom.vaults(owner);
        (uint256 nextRun, uint256 spent,) = loom.status(id);
        require(balance == 100 && nextRun == 1000 && spent == 0 && asset.balanceOf(PAYEE) == 0);
    }
}

contract SigningTest is Fixture {
    function testBadWindowsAndBatches() public {
        Loom.Permission memory p = rule();
        p.owner = WORKER;
        reject(p, Loom.MissingVault.selector);
        p.owner = owner;
        p.token = PAYEE;
        reject(p, Loom.InvalidToken.selector);
        p.token = address(token);
        p.start = 0;
        reject(p, Loom.InvalidWindow.selector);
        p.start = 2001;
        reject(p, Loom.InvalidWindow.selector);
        p.start = 1;
        p.end = 999;
        reject(p, Loom.InvalidWindow.selector);
        p = rule();
        p.amounts[0] = 0;
        reject(p, Loom.InvalidAmount.selector);
        p.amounts[0] = type(uint256).max;
        p.limit = type(uint256).max;
        reject(p, Loom.LimitTooLow.selector);
        p.recipients[0] = address(0);
        reject(p, Loom.InvalidRecipient.selector);
        p.recipients[0] = address(loom);
        reject(p, Loom.InvalidRecipient.selector);
        p.recipients = new address[](0);
        reject(p, Loom.InvalidBatch.selector);
        p.recipients = new address[](1);
        reject(p, Loom.InvalidBatch.selector);
        p.recipients = new address[](17);
        p.amounts = new uint256[](17);
        reject(p, Loom.InvalidBatch.selector);
    }

    function reject(Loom.Permission memory p, bytes4 reason) internal {
        vm.expectRevert(reason);
        loom.activate(p, "");
    }

    function testDomainAndMessageIntegrity() public {
        Loom.Permission memory p = rule();
        bytes memory sig = sign(p);
        Loom other = new Loom(token);
        vm.prank(owner);
        other.createVault();
        vm.expectRevert(Loom.InvalidSignature.selector);
        other.activate(p, sig);
        uint256 chain = block.chainid;
        vm.chainId(chain + 1);
        vm.expectRevert(Loom.InvalidSignature.selector);
        loom.activate(p, sig);
        vm.chainId(chain);
        p.executor = address(0);
        vm.expectRevert(Loom.InvalidSignature.selector);
        loom.activate(p, sig);
        p.executor = WORKER;
        p.recipients[1] = WORKER;
        vm.expectRevert(Loom.InvalidSignature.selector);
        loom.activate(p, sig);
        p = rule();
        p.amounts[0]++;
        vm.expectRevert(Loom.InvalidSignature.selector);
        loom.activate(p, sig);
        p = rule();
        p.minBalance++;
        vm.expectRevert(Loom.InvalidSignature.selector);
        loom.activate(p, sig);
        reject(p, Loom.InvalidSignature.selector);
    }

    function testRevocationAndReplay() public {
        Loom.Permission memory p = rule();
        bytes memory sig = sign(p);
        bytes32 id = loom.activate(p, sig);
        require(loom.ids(owner)[0] == id && loom.permission(id).executor == WORKER);
        vm.expectRevert(Loom.NonceUsed.selector);
        loom.activate(p, sig);
        vm.expectRevert(Loom.Unauthorized.selector);
        loom.revoke(id);
        vm.prank(owner);
        loom.revoke(id);
        expectFailure(id, 1000, Loom.Inactive.selector);
        vm.expectRevert(Loom.NonceUsed.selector);
        loom.activate(p, sig);
    }

    function testBurnUnusedNonce() public {
        Loom.Permission memory p = rule();
        bytes memory sig = sign(p);
        vm.prank(owner);
        loom.invalidateNonce(p.nonce);
        vm.expectRevert(Loom.NonceUsed.selector);
        loom.activate(p, sig);
        vm.expectRevert(Loom.NonceUsed.selector);
        vm.prank(owner);
        loom.invalidateNonce(p.nonce);
    }

    function testContractWalletChecksAtRegistration() public {
        ContractOwner signer = new ContractOwner();
        vm.prank(address(signer));
        loom.createVault();
        Loom.Permission memory p = rule();
        p.owner = address(signer);
        reject(p, Loom.InvalidSignature.selector);
        signer.approveDigest(loom.digest(p));
        bytes32 id = loom.activate(p, "");
        require(loom.permission(id).owner == address(signer));
    }
}

contract ExecutionTest is Fixture {
    function testDelayedSlotDoesNotAccumulateCredit() public {
        bytes32 id = activate(rule());
        vm.expectRevert(Loom.Unauthorized.selector);
        loom.execute(id, 1000);
        vm.warp(1200);
        run(id, 1000);
        (uint256 next, uint256 spent,) = loom.status(id);
        require(next == 1210 && spent == 25);
        expectFailure(id, 1000, Loom.WrongSlot.selector);
        expectFailure(id, 1210, Loom.OutsideWindow.selector);
        vm.warp(1210);
        run(id, 1210);
        (next, spent,) = loom.status(id);
        require(next == 0 && spent == 50 && token.balanceOf(PAYEE) == 30);
        expectFailure(id, 0, Loom.Inactive.selector);
    }

    function testInsufficientFundsAndConditionalThreshold() public {
        Loom.Permission memory p = rule();
        p.minBalance = 501;
        bytes32 id = activate(p);
        expectFailure(id, 1000, Loom.ConditionUnmet.selector);
        vm.prank(owner);
        loom.deposit(1);
        run(id, 1000);
        vm.prank(owner);
        loom.withdraw(475);
        p.nonce++;
        p.minBalance = 0;
        expectFailure(activate(p), 1000, Loom.InsufficientFunds.selector);
    }

    function testEndInclusiveAndExpiry() public {
        Loom.Permission memory p = rule();
        bytes32 id = activate(p);
        p.nonce++;
        bytes32 second = activate(p);
        vm.warp(2000);
        run(id, 1000);
        (uint256 next,,) = loom.status(id);
        require(next == 0);
        vm.warp(2001);
        expectFailure(second, 1000, Loom.OutsideWindow.selector);
    }

    function testOneTimePermissionless() public {
        Loom.Permission memory p = rule();
        p.executor = address(0);
        p.interval = 0;
        p.limit = type(uint256).max;
        bytes32 id = activate(p);
        loom.execute(id, 1000);
        expectFailure(id, 1000, Loom.Inactive.selector);
    }

    function testFuzzFrequency(uint256 interval, uint48 lag) public {
        Loom.Permission memory p = rule();
        p.interval = interval;
        p.end = type(uint256).max;
        bytes32 id = activate(p);
        uint256 actual = 1000 + uint256(lag);
        vm.warp(actual);
        run(id, 1000);
        (uint256 next, uint256 spent,) = loom.status(id);
        require(spent == 25);
        if (interval == 0 || interval > type(uint256).max - actual) {
            require(next == 0);
        } else {
            require(next > actual && next - actual == interval);
        }
    }

    function testFuzzCapBound(uint8 a, uint8 b, uint8 cushion) public {
        Loom.Permission memory p = rule();
        p.amounts[0] = uint256(a) % 80 + 1;
        p.amounts[1] = uint256(b) % 80 + 1;
        uint256 total = p.amounts[0] + p.amounts[1];
        p.limit = total + uint256(cushion);
        bytes32 id = activate(p);
        run(id, 1000);
        (uint256 next, uint256 spent,) = loom.status(id);
        require(spent == total && next == (cushion >= total ? 1010 : 0));
        require(token.balanceOf(PAYEE) == p.amounts[0] && token.balanceOf(p.recipients[1]) == p.amounts[1]);
    }
}
