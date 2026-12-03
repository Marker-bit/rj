"use client";

import { useLocalStorage } from "usehooks-ts";
import {
  defaultBookOrder,
  type BookListOrder,
  type BookOrder,
} from "@/lib/book-order";

const libraryOrders: readonly BookOrder[] = ["percent", "activity"];

export function useSavedBookOrder<T extends BookListOrder>(
  key: string,
  orders: readonly T[],
  fallback: T,
) {
  return useLocalStorage<T>(key, fallback, {
    initializeWithValue: false,
    deserializer: (stored) =>
      orders.find(
        (order) => stored === order || stored === JSON.stringify(order),
      ) ?? fallback,
  });
}

export function useBookOrder() {
  return useSavedBookOrder("orderBy", libraryOrders, defaultBookOrder);
}
