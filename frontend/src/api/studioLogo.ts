import type { StudioLogo } from './types.ts'
import { request } from './request.ts'

export const studioLogoApi = {
  get: () => request<{ logo: StudioLogo | null }>('GET', '/studio/logo'),
  save: (file: File) => {
    const form = new FormData()
    form.append('logo', file)
    return request<{ logo: StudioLogo | null }>('PUT', '/studio/logo', form)
  },
  remove: () => request<{ logo: StudioLogo | null }>('DELETE', '/studio/logo'),
}
