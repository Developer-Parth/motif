import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'
import { writeTone } from './lib/tone.mjs'

const port = 8792
const root = path.resolve(import.meta.dirname, '..')
const outDir = path.join(root, 'docs')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', 'dist'], { cwd: root, stdio: 'ignore' })

async function main() {
  fs.mkdirSync(outDir, { recursive: true })
  await sleep(900)
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--font-render-hinting=none']
  })
  const page = await browser.newPage()
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 })
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' })
  await page.evaluate(() => document.fonts.ready)
  const tonePath = path.join(outDir, 'bed.wav')
  writeTone(tonePath, { seconds: 4, frequency: 196 })
  const inputs = await page.$$('input[type=file]')
  await inputs[1].uploadFile(tonePath)
  await sleep(1600)
  await page.evaluate(() => {
    const clip = window.__motif.project().audio[0]
    if (clip) {
      window.__motif.setAudioFades(clip.id, 420, 620)
      window.__motif.setTime(1500)
    }
  })
  await sleep(600)
  await page.screenshot({ path: path.join(outDir, 'editor.png') })

  const layerId = await page.evaluate(() => window.__motif.selectByName('Title'))
  await page.evaluate((id) => {
    window.__motif.setTime(620)
  }, layerId)
  await sleep(300)
  const keyBox = await page.evaluate(() => {
    const keys = [...document.querySelectorAll('.tl-row.prop-row .kf')]
    const target = keys[1] || keys[0]
    const rect = target.getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  })
  await page.mouse.click(keyBox.x, keyBox.y)
  await sleep(300)
  await page.evaluate(() => {
    const panel = document.querySelector('.inspector')
    if (panel) panel.scrollTop = panel.scrollHeight
  })
  await sleep(400)
  await page.screenshot({ path: path.join(outDir, 'easing.png') })

  await page.evaluate(() => window.__motif.setTime(1500))
  await page.click('.btn-primary')
  await sleep(600)
  await page.screenshot({ path: path.join(outDir, 'export-panel.png') })
  const renderButton = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('.modal-foot .btn-primary')]
    const button = buttons[0]
    if (!button) return null
    const rect = button.getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, text: button.textContent }
  })
  if (renderButton) {
    await page.mouse.click(renderButton.x, renderButton.y)
    await sleep(4500)
    await page.screenshot({ path: path.join(outDir, 'export-result.png') })
  }
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
  await sleep(400)
  await page.screenshot({ path: path.join(outDir, 'narrow.png') })
  await browser.close()
  console.log(JSON.stringify({ renderButton, files: fs.readdirSync(outDir) }, null, 2))
}

main().catch((e) => { console.error(e); process.exitCode = 1 }).finally(() => server.kill())
