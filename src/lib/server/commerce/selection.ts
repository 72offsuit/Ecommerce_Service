import type { DatabaseSync } from "node:sqlite";
import { getCustomerById, listCustomers } from "./customers";
import { CommerceError } from "./errors";

export const SELECTED_USER_COOKIE = "commerce-test-user";

export function getSelectedUser(db: DatabaseSync, selectedUserId?: string) {
  const user = (selectedUserId ? getCustomerById(db, selectedUserId) : null)
    ?? listCustomers(db)[0];

  if (!user) {
    throw new CommerceError("선택할 수 있는 테스트 사용자가 없습니다.");
  }

  return user;
}
