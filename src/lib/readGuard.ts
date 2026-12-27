/**
 * Decides whether a finished read may be shown. A read is dropped when the account changed while it was in flight, or
 * when a later read has already been shown.
 */
export function createReadGuard() {
  let activeKey: string | null = null;
  let started = 0;
  let shown = 0;
  return {
    /** Call when the account being shown changes. */
    activate(key: string) {
      activeKey = key;
    },
    /** Call before a read starts. Call the returned function once when it finishes; true means its result may be used. */
    begin(key: string) {
      const id = ++started;
      return () => {
        if (key !== activeKey || id < shown) return false;
        shown = id;
        return true;
      };
    },
  };
}
