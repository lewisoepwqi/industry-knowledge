import { useEffect, useState } from 'react'

// A tiny external store lets the always-registered Settings status page pick up
// optional configForms/remote services without making them top-level injects.
export function createConfigAccessStore() {
  let value = null
  const listeners = new Set()
  return {
    getSnapshot: () => value,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set(next) {
      value = next
      for (const listener of listeners) listener()
    },
  }
}

// Cordis Reflect guards namespace properties by the caller's inject list and
// throws instead of returning undefined. Optional UI contributions must treat
// that throw as "namespace unavailable", never let it crash a slot render.
export { safeRemoteNamespace } from './configForm.js'

export function useConfigAccess(store) {
  const [value, setValue] = useState(() => store.getSnapshot())
  useEffect(() => {
    setValue(store.getSnapshot())
    return store.subscribe(() => setValue(store.getSnapshot()))
  }, [store])
  return value
}
