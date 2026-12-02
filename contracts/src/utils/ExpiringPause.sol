// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Emergency pause that lifts itself. A pause lasts at most `PAUSE_DURATION`; after that
///         the guarded functions work again without anyone acting, so a lost or absent owner can
///         never freeze them. A running pause cannot be extended, and pauses cannot be chained: a
///         new pause can only start `PAUSE_COOLDOWN` (8 days) after the start of the previous one.
///         That leaves at least 1 unpaused day between two pauses, even if the owner lifts a pause
///         early and pauses again right away.
abstract contract ExpiringPause {
    uint256 internal constant PAUSE_DURATION = 7 days;
    /// @dev Minimum time between the starts of two pauses: the longest pause plus 1 guaranteed day.
    uint256 internal constant PAUSE_COOLDOWN = 8 days;

    /// @notice Timestamp at which the current pause ends; 0 when no pause was set or it was lifted.
    uint256 public pausedUntil;

    /// @notice Timestamp at which the most recent pause started; 0 before the first pause.
    ///         Not reset by `unpause`.
    uint256 public lastPauseStart;

    event Paused(address account, uint256 until);
    event Unpaused(address account);

    error EnforcedPause();
    error ExpectedPause();
    error PauseCooldown();

    modifier whenNotPaused() {
        if (paused()) revert EnforcedPause();
        _;
    }

    function paused() public view returns (bool) {
        return block.timestamp < pausedUntil;
    }

    function _pause() internal {
        if (paused()) revert EnforcedPause();
        if (lastPauseStart != 0 && block.timestamp < lastPauseStart + PAUSE_COOLDOWN) revert PauseCooldown();
        lastPauseStart = block.timestamp;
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
