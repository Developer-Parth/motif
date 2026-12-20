import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'
import { writeTone } from './lib/tone.mjs'

const url = process.env.DEMO_URL || 'https://motif-zeta-cyan.vercel.app/'
const root = path.resolve(import.meta.dirname, '..')
const framesDir = path.join(root, 'demo-frames')
const outDir = path.join(root, 'docs')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function main() {
  fs.rmSync(framesDir, { recursive: true, force: true })
  fs.mkdirSync(framesDir, { recursive: true })
  fs.mkdirSync(outDir, { recursive: true })

  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1', '--hide-scrollbars']
  })
  const page = await browser.newPage()
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
  const t0 = Date.now()
  const log = (step) => console.log(`${step} ${((Date.now() - t0) / 1000).toFixed(1)}s`)
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
  log('loaded')
  await page.waitForSelector('.stage-canvas', { timeout: 15000 })
  log('canvas')
  await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2500))]))
  await sleep(900)
  log('fonts')

  const client = await page.target().createCDPSession()
  const frames = []
  let recording = true
  client.on('Page.screencastFrame', async (frame) => {
    if (recording) frames.push({ data: frame.data, ts: frame.metadata.timestamp })
    try {
      await client.send('Page.screencastFrameAck', { sessionId: frame.sessionId })
    } catch {
      return
    }
  })
  await client.send('Page.startScreencast', { format: 'jpeg', quality: 82, maxWidth: 1440, maxHeight: 900, everyNthFrame: 1 })

  await page.evaluate(() => {
    const style = document.createElement('style')
    style.textContent = `
      #demo-caption {
        position: fixed; left: 50%; bottom: 14px; transform: translateX(-50%);
        padding: 7px 14px; border-radius: 6px; background: rgba(12,12,14,0.92);
        border: 1px solid #2a2a31; color: #ececed; font: 500 12px 'Inter Tight', sans-serif;
        letter-spacing: 0.02em; z-index: 90; opacity: 0; transition: opacity 320ms ease;
        pointer-events: none; white-space: nowrap;
      }`
    document.head.appendChild(style)
  })
  const caption = async (text) => {
    await page.evaluate((value) => {
      let el = document.getElementById('demo-caption')
      if (!el) {
        el = document.createElement('div')
        el.id = 'demo-caption'
        document.body.appendChild(el)
      }
      el.textContent = value
      el.style.opacity = '1'
    }, text)
  }

  log('screencast')
  const moveTo = async (x, y, steps = 18) => {
    await page.mouse.move(x, y, { steps })
    await sleep(140)
  }

  await caption('A motion design engine that runs in the browser')
  await sleep(2200)
  const projectsButton = await page.evaluate(() => {
    const button = [...document.querySelectorAll('.topbar .btn')].find((b) => b.textContent.trim() === 'Projects')
    const rect = button.getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  })
  await moveTo(projectsButton.x, projectsButton.y)
  await page.mouse.click(projectsButton.x, projectsButton.y)
  await sleep(1900)
  const closeProjects = await page.evaluate(() => {
    const button = [...document.querySelectorAll('.modal-foot .btn')].find((b) => b.textContent.trim() === 'Close')
    if (!button) return null
    const rect = button.getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  })
  if (closeProjects) {
    await moveTo(closeProjects.x, closeProjects.y, 10)
    await page.mouse.click(closeProjects.x, closeProjects.y)
    await sleep(500)
  }
  await caption('Layers, keyframes, and bezier curves you can drag')
  await page.evaluate(() => window.__motif.setTime(1500))
  await sleep(700)
  await page.keyboard.press('Space')
  await sleep(2400)
  await page.keyboard.press('Space')
  await sleep(500)

  const layerRow = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.layer-row')]
    const row = rows.find((r) => r.textContent.includes('Title'))
    const rect = row.getBoundingClientRect()
    return { x: rect.x + 80, y: rect.y + rect.height / 2 }
  })
  await moveTo(layerRow.x, layerRow.y)
  await page.mouse.click(layerRow.x, layerRow.y)
  await sleep(600)

  const keyframe = await page.evaluate(() => {
    const keys = [...document.querySelectorAll('.tl-row.prop-row .kf')]
    const target = keys[1] || keys[0]
    if (!target) return null
    const rect = target.getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  })
  if (keyframe) {
    await page.evaluate(() => window.__motif.setTime(420))
    await sleep(400)
    await moveTo(keyframe.x, keyframe.y)
    await page.mouse.click(keyframe.x, keyframe.y)
    await sleep(500)
    await page.evaluate(() => {
      const panel = document.querySelector('.inspector')
      if (panel) panel.scrollTop = panel.scrollHeight
    })
    await sleep(700)
    const handle = await page.evaluate(() => {
      const circles = [...document.querySelectorAll('.bezier-svg circle')]
      const target = circles[2] || circles[1]
      if (!target) return null
      const rect = target.getBoundingClientRect()
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
    })
    if (handle) {
      await moveTo(handle.x, handle.y)
      await page.mouse.down()
      await page.mouse.move(handle.x + 34, handle.y + 46, { steps: 22 })
      await sleep(320)
      await page.mouse.move(handle.x + 52, handle.y + 64, { steps: 14 })
      await sleep(280)
      await page.mouse.up()
      await sleep(900)
    }
  }

  await caption('Audio: trim, gain, fades, waveform')
  const inputs = await page.$$('input[type=file]')
  const tonePath = path.join(root, 'demo-tone.wav')
  writeTone(tonePath, { seconds: 4, frequency: 196 })
  await inputs[1].uploadFile(tonePath)
  await sleep(1500)
  await page.evaluate(() => {
    const clip = window.__motif.project().audio[0]
    if (clip) window.__motif.setAudioFades(clip.id, 400, 600)
  })
  await page.evaluate(() => window.__motif.setTime(1200))
  await sleep(1400)

  await caption('Export: rendered frame by frame in a worker')
  const exportButton = await page.evaluate(() => {
    const rect = document.querySelector('.topbar .btn-primary').getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  })
  await moveTo(exportButton.x, exportButton.y)
  await page.mouse.click(exportButton.x, exportButton.y)
  await sleep(900)
  const halfScale = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('.export-grid .seg button')]
    const button = buttons.find((b) => b.textContent.trim() === '50%')
    if (!button) return null
    const rect = button.getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  })
  if (halfScale) {
    await moveTo(halfScale.x, halfScale.y, 10)
    await page.mouse.click(halfScale.x, halfScale.y)
    await sleep(500)
  }
  const renderButton = await page.evaluate(() => {
    const rect = document.querySelector('.modal-foot .btn-primary').getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  })
  await moveTo(renderButton.x, renderButton.y)
  await page.mouse.click(renderButton.x, renderButton.y)
  await page.waitForSelector('video.preview', { timeout: 25000 }).catch(() => null)
  await sleep(900)
  await page.evaluate(() => {
    const video = document.querySelector('video.preview')
    if (video) {
      video.muted = true
      video.currentTime = 0
      void video.play()
    }
  })
  await sleep(3200)
  await page.screenshot({ path: path.join(outDir, 'export-result.png') })
  await caption('motif-zeta-cyan.vercel.app')
  await sleep(2600)

  recording = false
  log('stop')
  await client.send('Page.stopScreencast')
  await browser.close()
  log('closed')

  const first = frames[0]?.ts ?? 0
  const last = frames[frames.length - 1]?.ts ?? first
  const list = []
  for (let i = 0; i < frames.length; i++) {
    const file = path.join(framesDir, `f${String(i).padStart(5, '0')}.jpg`)
    fs.writeFileSync(file, Buffer.from(frames[i].data, 'base64'))
    const next = i + 1 < frames.length ? frames[i + 1].ts : last + 0.08
    const duration = Math.max(0.04, next - frames[i].ts)
    list.push(`file '${file}'`)
    list.push(`duration ${duration.toFixed(3)}`)
  }
  list.push(`file '${path.join(framesDir, `f${String(frames.length - 1).padStart(5, '0')}.jpg`)}'`)
  const listPath = path.join(framesDir, 'list.txt')
  fs.writeFileSync(listPath, list.join('\n'))

  const demoPath = path.join(outDir, 'demo.mp4')
  const result = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-vf', 'fps=30,scale=1440:900', '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', demoPath],
    { encoding: 'utf8' }
  )
  const size = fs.existsSync(demoPath) ? fs.statSync(demoPath).size : 0
  console.log(
    JSON.stringify(
      {
        frames: frames.length,
        seconds: Number((last - first).toFixed(2)),
        size,
        stderr: result.stderr?.slice(0, 400) ?? '',
        demoPath
      },
      null,
      2
    )
  )
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
