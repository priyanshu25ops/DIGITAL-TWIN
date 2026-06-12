import './globals.css'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Green Horizon - Precision Farming & Digital Twin',
  description: 'Smart Agriculture System based on Edge-Fog-Cloud Architecture',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
