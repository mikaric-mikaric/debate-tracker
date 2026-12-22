// Settings kept in this browser, like the theme. A browser that blocks storage simply does not keep them.
export const kept = {
  get: name => {
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  // null removes it
  set: (name, value) => {
    try {
      if (value == null) localStorage.removeItem(name);
      else localStorage.setItem(name, value);
    } catch {}
  },
};
