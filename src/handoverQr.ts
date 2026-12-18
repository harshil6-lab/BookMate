// Version 1-L QR for a six-digit OTP: numeric encoding, one RS block, mask 0.
export function handoverQr(code: string) {
  if (!/^\d{6}$/.test(code)) return ''
  const size = 21
  const bits = (n: number, length: number) => n.toString(2).padStart(length, '0')
  const encoded = '0001' + bits(6, 10) + bits(Number(code.slice(0, 3)), 10) + bits(Number(code.slice(3)), 10) + '0000'
  const data = encoded.padEnd(40, '0').match(/.{8}/g)!.map(byte => parseInt(byte, 2))
  for (let pad = 0; data.length < 19; pad++) data.push(pad % 2 ? 0x11 : 0xec)
  const multiply = (a: number, b: number) => {
    let product = 0
    while (b) {
      if (b & 1) product ^= a
      a = (a << 1) ^ (a & 128 ? 0x11d : 0)
      b >>>= 1
    }
    return product
  }
  let generator = [1]
  for (let i = 0, root = 1; i < 7; i++, root = multiply(root, 2)) {
    const next = [...generator, 0]
    generator.forEach((coefficient, index) => { next[index + 1] ^= multiply(coefficient, root) })
    generator = next
  }
  const stream = [...data, ...Array<number>(7).fill(0)]
  data.forEach((_, i) => {
    const lead = stream[i]
    generator.forEach((coefficient, j) => { stream[i + j] ^= multiply(lead, coefficient) })
  })
  const payload = [...data, ...stream.slice(19)].map(byte => bits(byte, 8)).join('')
  const matrix = Array.from({ length: size }, () => Array<boolean | undefined>(size))
  const put = (x: number, y: number, value: boolean) => { if (matrix[y] && x >= 0 && x < size) matrix[y][x] = value }
  for (let i = 0; i < size; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0) }
  for (const [cx, cy] of [[3, 3], [17, 3], [3, 17]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const radius = Math.max(Math.abs(dx), Math.abs(dy))
      put(cx + dx, cy + dy, radius !== 2 && radius !== 4)
    }
  }
  const format = (i: number) => Boolean((0x77c4 >>> i) & 1)
  for (let i = 0; i <= 5; i++) put(8, i, format(i))
  put(8, 7, format(6)); put(8, 8, format(7)); put(7, 8, format(8))
  for (let i = 9; i <= 14; i++) put(14 - i, 8, format(i))
  for (let i = 0; i <= 7; i++) put(size - 1 - i, 8, format(i))
  for (let i = 8; i <= 14; i++) put(8, size - 15 + i, format(i))
  put(8, size - 8, true)
  let bit = 0
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right--
    for (let row = 0; row < size; row++) {
      const y = ((right + 1) & 2) === 0 ? size - 1 - row : row
      for (let x = right; x >= right - 1; x--) {
        if (matrix[y][x] === undefined) put(x, y, (payload[bit++] === '1') !== ((x + y) % 2 === 0))
      }
    }
  }
  return matrix.map((row, y) => row.map((dark, x) => dark ? `M${x},${y}h1v1h-1z` : '').join('')).join('')
}
