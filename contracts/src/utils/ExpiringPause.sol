// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Emergency pause that lifts itself. A pause lasts at most `PAUSE_DURATION`; after that
///         the guarded functions work again without anyone acting, so a lost or absent owner can
///         never freeze them. A running pause cannot be extended: a new pause can only start once
///         the previous one has ended (expired or lifted).
abstract contract ExpiringPause {
    uint256 internal constant PAUSE_DURATION = 7 days;

    /// @notice Timestamp at which the current pause ends; 0 when no pause was set or it was lifted.
    uint256 public pausedUntil;

    event Paused(address account, uint256 until);
    event Unpaused(address account);

    error EnforcedPause();
    error ExpectedPause();

    modifier whenNotPaused() {
        if (paused()) revert EnforcedPause();
        _;
    }

    function paused() public view returns (bool) {
        return block.timestamp < pausedUntil;
    }

    function _pause() internal {
        if (paused()) revert EnforcedPause();
        uint256 until = block.timestamp + PAUSE_DURATION;
        pausedUntil = until;
        emit Paused(msg.sender, until);
    }

    function _unpause() internal {
        if (!paused()) revert ExpectedPause();
        pausedUntil = 0;
        emit Unpaused(msg.sender);
    }
}
