import { resolve4 } from 'node:dns/promises'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { BlockList, isIP } from 'node:net'

const denied = new BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
]) denied.addSubnet(network, prefix, 'ipv4')

export const publicAddress = address => isIP(address) === 4 && !denied.check(address, 'ipv4')
const error = (code, message) => Object.assign(new Error(message), { code })

export async function requestPublicDocument(url, { signal, maxBytes }) {
  const u = new URL(url)
  const addresses = isIP(u.hostname) ? [u.hostname] : await resolve4(u.hostname)
  if (addresses.length === 0 || addresses.some(address => !publicAddress(address))) {
    throw error('UNAUTHORIZED', 'DNS returned a disallowed address')
  }
  signal.throwIfAborted()
  const request = u.protocol === 'https:' ? httpsRequest : httpRequest
  return new Promise((resolve, reject) => {
    const req = request(u, {
      agent: false,
      family: 4,
      signal,
      lookup: (_host, _options, callback) => callback(null, addresses[0], 4),
      headers: { 'Accept-Encoding': 'identity' },
    }, res => {
      const status = res.statusCode
      if (status < 200 || status >= 300) {
        resolve({ status })
        res.destroy()
        return
      }
      const tooLarge = () => error('RESPONSE_TOO_LARGE', 'Response exceeds configured byte limit')
      if (Number(res.headers['content-length']) > maxBytes) {
        reject(tooLarge())
        res.destroy()
        return
      }
      const chunks = []
      let size = 0
      res.on('error', reject)
      res.on('data', chunk => {
        size += chunk.length
        if (size > maxBytes) {
          reject(tooLarge())
          res.destroy()
        } else {
          chunks.push(chunk)
        }
      })
      res.on('end', () => resolve({ status, mime: res.headers['content-type'], body: Buffer.concat(chunks) }))
    })
    req.on('error', reject)
    req.end()
  })
}
