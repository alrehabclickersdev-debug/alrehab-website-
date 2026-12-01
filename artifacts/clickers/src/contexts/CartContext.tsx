import { createContext, useContext, useReducer, useEffect, type ReactNode } from 'react';

export type CartItemFormat = 'physical' | 'ebook' | 'both';

export interface CartItem {
  bookId: string;
  title: string;
  coverUrl: string;
  price: number;
  quantity: number;
  format: CartItemFormat;
}

export function getCartKey(bookId: string, format: CartItemFormat): string {
  return `${bookId}:${format}`;
}

interface CartState {
  items: CartItem[];
  isOpen: boolean;
}

type CartAction =
  | { type: 'ADD_ITEM'; payload: CartItem }
  | { type: 'REMOVE_ITEM'; payload: { bookId: string; format?: CartItemFormat } }
  | { type: 'UPDATE_QTY'; payload: { bookId: string; format?: CartItemFormat; quantity: number } }
  | { type: 'CLEAR' }
  | { type: 'TOGGLE_DRAWER' }
  | { type: 'OPEN_DRAWER' }
  | { type: 'CLOSE_DRAWER' }
  | { type: 'LOAD'; payload: CartItem[] };

function normalizeFormat(fmt: string | undefined): CartItemFormat {
  if (fmt === 'digital' || fmt === 'ebook') return 'ebook';
  if (fmt === 'both') return 'both';
  return 'physical';
}

function matchesItem(item: CartItem, bookId: string, format?: CartItemFormat): boolean {
  if (item.bookId !== bookId) return false;
  return format ? item.format === format : true;
}

function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case 'ADD_ITEM': {
      const normalizedItem: CartItem = {
        ...action.payload,
        format: normalizeFormat(action.payload.format),
        quantity: normalizeFormat(action.payload.format) === 'ebook' ? 1 : Math.max(1, action.payload.quantity || 1),
      };
      const existing = state.items.find((i) => matchesItem(i, normalizedItem.bookId, normalizedItem.format));
      if (existing) {
        // Pure ebook quantity stays at 1 per customer account
        if (normalizedItem.format === 'ebook') {
          return state;
        }
        return {
          ...state,
          items: state.items.map((i) =>
            matchesItem(i, normalizedItem.bookId, normalizedItem.format)
              ? { ...i, quantity: i.quantity + normalizedItem.quantity, price: normalizedItem.price }
              : i
          ),
        };
      }
      return { ...state, items: [...state.items, normalizedItem] };
    }
    case 'REMOVE_ITEM':
      return {
        ...state,
        items: state.items.filter((i) => !matchesItem(i, action.payload.bookId, action.payload.format)),
      };
    case 'UPDATE_QTY':
      return {
        ...state,
        items: state.items.map((i) => {
          if (!matchesItem(i, action.payload.bookId, action.payload.format)) return i;
          if (i.format === 'ebook') return { ...i, quantity: 1 };
          return { ...i, quantity: Math.max(1, action.payload.quantity) };
        }),
      };
    case 'CLEAR':
      return { ...state, items: [] };
    case 'TOGGLE_DRAWER':
      return { ...state, isOpen: !state.isOpen };
    case 'OPEN_DRAWER':
      return { ...state, isOpen: true };
    case 'CLOSE_DRAWER':
      return { ...state, isOpen: false };
    case 'LOAD':
      return {
        ...state,
        items: (action.payload || []).map((i) => ({
          ...i,
          format: normalizeFormat((i as any).format),
          quantity: normalizeFormat((i as any).format) === 'ebook' ? 1 : Math.max(1, i.quantity || 1),
        })),
      };
    default:
      return state;
  }
}

interface CartContextValue {
  items: CartItem[];
  isOpen: boolean;
  totalItems: number;
  totalPrice: number;
  hasPhysicalItems: boolean;
  hasEbookItems: boolean;
  addItem: (item: CartItem) => void;
  removeItem: (bookId: string, format?: CartItemFormat) => void;
  updateQuantity: (bookId: string, quantity: number, format?: CartItemFormat) => void;
  clear: () => void;
  openCart: () => void;
  closeCart: () => void;
  toggleCart: () => void;
  isInCart: (bookId: string, format?: CartItemFormat) => boolean;
}

const CartContext = createContext<CartContextValue | null>(null);
const CART_KEY = 'alrehab_cart';
const LEGACY_CART_KEY = 'zahmet_kotab_cart';

function safeSaveCart(items: CartItem[]) {
  const serialized = JSON.stringify(items);
  try {
    localStorage.setItem(CART_KEY, serialized);
  } catch {
    try {
      localStorage.removeItem('CLICKERS_OFFLINE_CACHE');
      localStorage.removeItem(LEGACY_CART_KEY);
      localStorage.setItem(CART_KEY, serialized);
    } catch {
      console.warn('Cart storage quota exceeded; maintaining cart in memory.');
    }
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(cartReducer, { items: [], isOpen: false });

  useEffect(() => {
    try {
      localStorage.removeItem('CLICKERS_OFFLINE_CACHE');
      const saved = localStorage.getItem(CART_KEY) || localStorage.getItem(LEGACY_CART_KEY);
      if (saved) {
        dispatch({ type: 'LOAD', payload: JSON.parse(saved) });
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    safeSaveCart(state.items);
  }, [state.items]);

  const totalItems = state.items.reduce((acc, i) => acc + i.quantity, 0);
  const totalPrice = state.items.reduce((acc, i) => acc + i.price * i.quantity, 0);
  const hasPhysicalItems = state.items.some((i) => i.format === 'physical' || i.format === 'both');
  const hasEbookItems = state.items.some((i) => i.format === 'ebook' || i.format === 'both');

  return (
    <CartContext.Provider
      value={{
        items: state.items,
        isOpen: state.isOpen,
        totalItems,
        totalPrice,
        hasPhysicalItems,
        hasEbookItems,
        addItem: (item) => dispatch({ type: 'ADD_ITEM', payload: item }),
        removeItem: (id, format) => dispatch({ type: 'REMOVE_ITEM', payload: { bookId: id, format } }),
        updateQuantity: (id, qty, format) => dispatch({ type: 'UPDATE_QTY', payload: { bookId: id, format, quantity: qty } }),
        clear: () => dispatch({ type: 'CLEAR' }),
        openCart: () => dispatch({ type: 'OPEN_DRAWER' }),
        closeCart: () => dispatch({ type: 'CLOSE_DRAWER' }),
        toggleCart: () => dispatch({ type: 'TOGGLE_DRAWER' }),
        isInCart: (id, format) => state.items.some((i) => matchesItem(i, id, format)),
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
