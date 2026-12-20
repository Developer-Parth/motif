import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const port = 8791
const root = path.resolve(import.meta.dirname, '..')
const outDir = path.join(root, 'verify-out')

const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', 'dist'], {
  cwd: root,
  stdio: 'ignore'
})

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function main() {
  fs.mkdirSync(outDir, { recursive: true })
  await sleep(900)
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-gpu']
  })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.setViewport({ width: 1440, height: 900 })
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' })
  const caps = await page.evaluate(async () => {
    const encoder = typeof VideoEncoder !== 'undefined'
    const check = async (codec) => {
      if (!encoder) return false
      const result = await VideoEncoder.isConfigSupported({ codec, width: 960, height: 540, bitrate: 6000000, framerate: 30 })
      return Boolean(result.supported)
    }
    return { encoder, avc: await check('avc1.4d0028'), vp9: await check('vp09.00.10.08') }
  })
  const mp4 = await page.evaluate(() => window.__motif.exportTest({ fps: 30, duration: 2000, format: 'mp4', scale: 0.5 }))
  fs.writeFileSync(path.join(outDir, 'motif.mp4'), Buffer.from(mp4.b64, 'base64'))
  const webm = await page.evaluate(() => window.__motif.exportTest({ fps: 30, duration: 1000, format: 'webm', scale: 0.5 }))
  fs.writeFileSync(path.join(outDir, 'motif.webm'), Buffer.from(webm.b64, 'base64'))
  delete mp4.b64
  delete webm.b64
  await browser.close()
  console.log(JSON.stringify({ caps, mp4, webm, errors }, null, 2))
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => server.kill())
