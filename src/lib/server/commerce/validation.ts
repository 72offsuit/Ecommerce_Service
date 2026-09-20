import type { DatabaseSync } from "node:sqlite";
import { getProductById } from "./catalog.ts";
import { getCustomerById } from "./customers.ts";
import { CommerceError } from "./errors.ts";
import type { Product, Customer } from "./models.ts";
import { MAX_ITEM_QUANTITY, MIN_ITEM_QUANTITY } from "./quantity.ts";

export function assertUser(db: DatabaseSync, userId: string): Customer {
  const user = getCustomerById(db, userId);
  if (!user) {
    throw new CommerceError("고객 정보를 확인할 수 없습니다. 새로고침 후 다시 시도해 주세요.");
  }
  return user;
}

export function assertProduct(db: DatabaseSync, productId: string): Product {
  const product = getProductById(db, productId);
  if (!product) {
    throw new CommerceError("상품을 찾을 수 없습니다.");
  }
  return product;
}

export function assertActiveProduct(db: DatabaseSync, productId: string): Product {
  const product = assertProduct(db, productId);
  if (!product.activeStatus) {
    throw new CommerceError("판매가 종료된 상품입니다. 장바구니에서 삭제해 주세요.");
  }
  return product;
}

export function assertQuantity(quantity: number): void {
  if (!Number.isInteger(quantity) || quantity < MIN_ITEM_QUANTITY || quantity > MAX_ITEM_QUANTITY) {
    throw new CommerceError(`수량은 ${MIN_ITEM_QUANTITY}~${MAX_ITEM_QUANTITY}개의 정수로 입력해 주세요.`);
  }
}

export function assertAmount(amount: number): number {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new CommerceError("계산할 수 있는 주문 금액 범위를 초과했습니다.");
  }
  return amount;
}
