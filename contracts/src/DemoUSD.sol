// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Valueless, freely minted demonstration currency. No affiliation with an issuer.
contract DemoUSD is ERC20 {
    constructor() ERC20("Relayloom demo dollar", "dUSD") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    /// @notice Mint test funds to the caller.
    function faucet(uint256 amount) external {
        _mint(msg.sender, amount);
    }
}
