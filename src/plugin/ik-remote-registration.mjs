import { IK_REMOTE } from '../shared/ik-remote.js'

// One package-face registration owns both namespaces. The Gateway resolves each
// descriptor.service from this scope, so the config and review services must be
// constructed in the same scope that registers the contribution.
export function registerIkRemote(ctx) {
  return ctx.effect(() => ctx.typert.register({
    package: IK_REMOTE.package,
    face: 'host',
    schemas: [],
    model: { services: [], events: [], objects: [] },
    invocations: IK_REMOTE.descriptors,
  }), 'dsh-ik: configuration and review Remote')
}
