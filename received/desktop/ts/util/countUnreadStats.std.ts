// Copyright Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only
// Extracted from Signal Desktop for Received.
export function getUnreadCountForBadge(
  unreadStats: UnreadStats,
  unreadCountBadgeType: UnreadCountBadgeType
): number {
  const unreadCount =
    unreadCountBadgeType === 'unread-chats'
      ? unreadStats.unreadChatsCount
      : unreadStats.unreadCount;

  return unreadCount + unreadStats.readChatsMarkedUnreadCount;
}
