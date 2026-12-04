import { IK_CONFIG_REMOTE } from './ik-config-remote.js'
import { IK_REVIEW_REMOTE } from './ik-review-remote.js'

// The browser Remote registry accepts one contribution per package. Keep the
// configuration and review descriptors in a single mount so both namespaces
// share one package registration.
export const IK_REMOTE = {
  package: 'dsh-industry-knowledge',
  descriptors: [...IK_CONFIG_REMOTE.descriptors, ...IK_REVIEW_REMOTE.descriptors],
}
