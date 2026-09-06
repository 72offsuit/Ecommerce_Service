import type { DatabaseSync } from "node:sqlite";
import { listUsers } from "./catalog";
import { CommerceError } from "./errors";

export const SELECTED_USER_COOKIE = "commerce-test-user";

export function getSelectedUser(db: DatabaseSync, selectedUserId?: string) {
  const users = listUsers(db);
  const user = users.find(({ id }) => id === selectedUserId) ?? users[0];

  if (!user) {
    throw new CommerceError("선택할 수 있는 테스트 사용자가 없습니다.");
  }

  return user;
}
