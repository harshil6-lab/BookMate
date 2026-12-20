type BrandLogoProps = {
  tone?: 'light' | 'dark'
  markOnly?: boolean
  decorative?: boolean
  className?: string
}

export default function BrandLogo({
  tone = 'light',
  markOnly = false,
  decorative = false,
  className = 'h-8',
}: BrandLogoProps) {
  const asset = `bookmate${markOnly ? '-mark' : ''}${tone === 'dark' ? '-dark' : ''}.svg`
  return <img
    src={`${import.meta.env.BASE_URL}brand/${asset}`}
    alt={decorative ? '' : 'BookMate'}
    width={markOnly ? 48 : 234}
    height={48}
    className={`block w-auto shrink-0 ${className}`}
  />
}
