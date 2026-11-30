// The one localStorage adapter. Blocked storage (private modes, embedded views): normally ignored. A durable account deletion needs storage failures to propagate.
export const store = {
  get: (k, strict = false) => { try { return localStorage.getItem(k); } catch (error) { if (strict) throw error; return null; } },
  set: (k, v, strict = false) => { try { localStorage.setItem(k, v); } catch (error) { if (strict) throw error; } },
  remove: (k, strict = false) => { try { localStorage.removeItem(k); } catch (error) { if (strict) throw error; } },
};
