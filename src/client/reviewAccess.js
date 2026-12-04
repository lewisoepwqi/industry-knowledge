import { useEffect, useState } from 'react'

export function createReviewAccessStore() {
  let value = null
  const listeners = new Set()
  const waiters = new Set()
  return {
    getSnapshot: () => value,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set(next) {
      value = next
      for (const listener of listeners) listener()
      if (value?.review) {
        for (const waiter of waiters) waiter.resolve(value.review)
        waiters.clear()
      }
    },
    waitForReview(timeoutMs = 5000) {
      if (value?.review) return Promise.resolve(value.review)
      return new Promise((resolve, reject) => {
        const waiter = { resolve, reject, timer: null }
        waiter.timer = setTimeout(() => {
          waiters.delete(waiter)
          reject(new Error('审核服务尚未就绪'))
        }, timeoutMs)
        waiters.add(waiter)
      })
    },
  }
}

export function useReviewAccess(store) {
  const [value, setValue] = useState(() => store.getSnapshot())
  useEffect(() => {
    setValue(store.getSnapshot())
    return store.subscribe(() => setValue(store.getSnapshot()))
  }, [store])
  return value
}
