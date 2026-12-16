// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20, SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";

/// @title Relayloom token vaults
/// @notice Each owner can preauthorize fixed transfers. No operator can change a payout.
/// @dev Requires a trusted, non-rebasing, exact-transfer ERC-20. All amounts use token base units.
contract Loom is EIP712, ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Vault {
        bool created;
        uint256 balance;
    }

    /// @dev A zero executor opens execution to anyone. A zero interval schedules one payment.
    struct Permission {
        address owner;
        address executor;
        address token;
        address[] recipients;
        uint256[] amounts;
        uint256 limit;
        uint256 minBalance;
        uint256 start;
        uint256 end;
        uint256 interval;
        uint256 nonce;
    }

    struct Status {
        uint256 nextRun;
        uint256 spent;
        bool revoked;
    }

    bytes32 private constant PERMISSION_TYPE_HASH = keccak256(
        "Permission(address owner,address executor,address token,address[] recipients,uint256[] amounts,uint256 limit,uint256 minBalance,uint256 start,uint256 end,uint256 interval,uint256 nonce)"
    );
    IERC20 public immutable token;
    mapping(address => Vault) public vaults;
    mapping(address => mapping(uint256 => bool)) public used;
    mapping(bytes32 => Status) public status;
    mapping(bytes32 => Permission) private rules;
    mapping(address => bytes32[]) private owned;
    mapping(bytes32 => uint256) private totals;

    error InvalidToken();
    error VaultExists();
    error MissingVault();
    error InvalidAmount();
    error InexactDeposit();
    error InsufficientFunds();
    error NonceUsed();
    error InvalidWindow();
    error InvalidBatch();
    error InvalidRecipient();
    error LimitTooLow();
    error InvalidSignature();
    error Unauthorized();
    error Inactive();
    error WrongSlot();
    error OutsideWindow();
    error ConditionUnmet();

    event VaultCreated(address indexed owner);
    event Deposited(address indexed owner, uint256 amount);
    event Withdrawn(address indexed owner, uint256 amount);
    event NonceInvalidated(address indexed owner, uint256 nonce);
    event Activated(bytes32 indexed id, address indexed owner, address indexed executor, Permission p);
    event Revoked(bytes32 indexed id, address indexed owner);
    event Executed(bytes32 indexed id, address indexed owner, address indexed executor, uint256 slot, uint256 amount);

    constructor(IERC20 asset) EIP712("Relayloom", "1") {
        if (address(asset).code.length == 0) revert InvalidToken();
        token = asset;
    }

    /// @notice Register a single vault keyed by the caller.
    function createVault() external {
        if (vaults[msg.sender].created) revert VaultExists();
        vaults[msg.sender].created = true;
        emit VaultCreated(msg.sender);
    }

    /// @notice Fund the caller's vault using a prior token allowance.
    function deposit(uint256 amount) external nonReentrant {
        if (!vaults[msg.sender].created) revert MissingVault();
        if (amount == 0) revert InvalidAmount();
        uint256 beforeBalance = token.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), amount);
        if (token.balanceOf(address(this)) != beforeBalance + amount) revert InexactDeposit();
        vaults[msg.sender].balance += amount;
        emit Deposited(msg.sender, amount);
    }

    /// @notice Return available balance to the caller. Scheduled amounts are not reserved.
    function withdraw(uint256 amount) external nonReentrant {
        if (amount == 0) revert InvalidAmount();
        if (vaults[msg.sender].balance < amount) revert InsufficientFunds();
        vaults[msg.sender].balance -= amount;
        token.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }

    /// @notice All historical ids. Index Activated events for large histories.
    function ids(address owner) external view returns (bytes32[] memory) {
        return owned[owner];
    }

    /// @notice The immutable signed parameters, or an empty tuple if unknown.
    function permission(bytes32 id) external view returns (Permission memory) {
        return rules[id];
    }

    /// @notice Compute the EIP-712 permission id bound to this deployment and chain.
    function digest(Permission calldata p) public view returns (bytes32) {
        bytes32 recipientsHash = keccak256(abi.encodePacked(p.recipients));
        bytes32 amountsHash = keccak256(abi.encodePacked(p.amounts));
        return _hashTypedDataV4(
            keccak256(
                abi.encode(
                    PERMISSION_TYPE_HASH,
                    p.owner,
                    p.executor,
                    p.token,
                    recipientsHash,
                    amountsHash,
                    p.limit,
                    p.minBalance,
                    p.start,
                    p.end,
                    p.interval,
                    p.nonce
                )
            )
        );
    }

    /// @notice Anyone may register a signed rule. A signature is consumed once, even after revocation.
    function activate(Permission calldata p, bytes calldata signature) external nonReentrant returns (bytes32 id) {
        if (!vaults[p.owner].created) revert MissingVault();
        if (p.token != address(token)) revert InvalidToken();
        if (used[p.owner][p.nonce]) revert NonceUsed();
        if (p.start == 0 || p.end < p.start || p.end < block.timestamp) revert InvalidWindow();
        uint256 count = p.recipients.length;
        if (count == 0 || count > 16 || count != p.amounts.length) revert InvalidBatch();
        uint256 total = 0;
        for (uint256 i; i < count; ++i) {
            if (p.recipients[i] == address(0) || p.recipients[i] == address(this)) revert InvalidRecipient();
            if (p.amounts[i] == 0) revert InvalidAmount();
            if (p.amounts[i] > p.limit - total) revert LimitTooLow();
            total += p.amounts[i];
        }
        id = digest(p);
        if (!SignatureChecker.isValidSignatureNowCalldata(p.owner, id, signature)) revert InvalidSignature();
        used[p.owner][p.nonce] = true;
        rules[id] = p;
        totals[id] = total;
        owned[p.owner].push(id);
        status[id].nextRun = p.start;
        emit Activated(id, p.owner, p.executor, p);
    }

    /// @notice Burn the caller's nonce before activation. Use revoke for already active grants.
    function invalidateNonce(uint256 nonce) external {
        if (used[msg.sender][nonce]) revert NonceUsed();
        used[msg.sender][nonce] = true;
        emit NonceInvalidated(msg.sender, nonce);
    }

    /// @notice Permanently stop execution of the caller's registered permission.
    function revoke(bytes32 id) external {
        if (rules[id].owner != msg.sender) revert Unauthorized();
        status[id].revoked = true;
        emit Revoked(id, msg.sender);
    }

    /// @notice Execute one entire batch, consuming the expected positive nextRun timestamp.
    /// @dev A late call starts a new interval. Missed intervals cannot be claimed together.
    function execute(bytes32 id, uint256 slot) external nonReentrant {
        Permission storage p = rules[id];
        Status storage s = status[id];
        if (s.revoked || s.nextRun == 0) revert Inactive();
        if (s.nextRun != slot) revert WrongSlot();
        if (p.executor != address(0) && p.executor != msg.sender) revert Unauthorized();
        if (block.timestamp < slot || block.timestamp > p.end) revert OutsideWindow();

        Vault storage v = vaults[p.owner];
        uint256 total = totals[id];
        if (v.balance < p.minBalance) revert ConditionUnmet();
        if (v.balance < total) revert InsufficientFunds();

        // Activation and the continuation test guarantee one complete batch fits the cap.
        v.balance -= total;
        s.spent += total;
        bool continues = p.interval != 0 && p.interval <= p.end - block.timestamp && total <= p.limit - s.spent;
        s.nextRun = continues ? block.timestamp + p.interval : 0;
        for (uint256 i; i < p.recipients.length; ++i) {
            token.safeTransfer(p.recipients[i], p.amounts[i]);
        }
        emit Executed(id, p.owner, msg.sender, slot, total);
    }
}
