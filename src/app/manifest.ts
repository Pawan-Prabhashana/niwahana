import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {
  return { name: 'Niwahana', short_name: 'Niwahana', description: 'Plan a home in stages.', start_url: '/plan', display: 'standalone', background_color: '#eef1ed', theme_color: '#004aad', icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] };
}
