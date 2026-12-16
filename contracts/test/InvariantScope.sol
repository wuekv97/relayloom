// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @dev Foundry queries each optional scope by selector on every invariant test.
///      Only handlers from targetContracts are included, without per-selector overrides.
abstract contract InvariantScope {
    struct Selector {
        address target;
        bytes4[] selectors;
    }

    struct ArtifactSelector {
        string artifact;
        bytes4[] selectors;
    }

    struct Interface {
        address target;
        string[] artifacts;
    }
    function targetContracts() external view virtual returns (address[] memory);

    function targetArtifactSelectors() external pure returns (ArtifactSelector[] memory) {
        return new ArtifactSelector[](0);
    }

    function targetArtifacts() external pure returns (string[] memory) {
        return new string[](0);
    }

    function excludeArtifacts() external pure returns (string[] memory) {
        return new string[](0);
    }

    function excludeSenders() external pure returns (address[] memory) {
        return new address[](0);
    }

    function excludeContracts() external pure returns (address[] memory) {
        return new address[](0);
    }

    function targetInterfaces() external pure returns (Interface[] memory) {
        return new Interface[](0);
    }

    function targetSelectors() external pure returns (Selector[] memory) {
        return new Selector[](0);
    }

    function excludeSelectors() external pure returns (Selector[] memory) {
        return new Selector[](0);
    }
}
