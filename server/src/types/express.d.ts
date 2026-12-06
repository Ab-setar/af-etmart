declare global {
  namespace Express {
    interface Request {
      id?: string;
      validated?: { params?: unknown; query?: unknown; body?: unknown };
      auth?: { userId: string; role: 'customer' | 'seller' | 'admin' };
    }
  }
}

export {};
