import { useEffect, useState } from 'react'

// 跨座位的最小导航状态：工具卡/右栏要求"在主面板打开某条主张"时，
// 主面板下次挂载（或已挂载）读取一次。刻意不做成 DOM 事件或全局总线。
let pendingClaimId = null
const listeners = new Set()

export function setPendingClaim(claimId) {
  if (typeof claimId !== 'string' || claimId.length === 0) return
  pendingClaimId = claimId
  for (const listener of listeners) listener()
}

export function takePendingClaim() {
  const value = pendingClaimId
  pendingClaimId = null
  return value
}

export function usePendingClaim() {
  const [value, setValue] = useState(() => takePendingClaim())
  useEffect(() => {
    const listener = () => setValue(takePendingClaim())
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }, [])
  return value
}