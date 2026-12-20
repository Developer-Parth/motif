import { execFileSync, spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const port = 8791
const root = path.resolve(import.meta.dirname, '..')
const outDir = path.join(root, 'verify-out')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const baseUrl = process.env.BASE_URL || `http://127.0.0.1:${port}/`
const server = process.env.BASE_URL
  ? null
  : spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', 'dist'], {
      cwd: root,
      stdio: 'ignore'
    })

function check(name, condition, detail) {
  return { name, pass: Boolean(condition), detail }
}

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
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`)
  })
  await page.setViewport({ width: 1440, height: 900 })
  await page.goto(baseUrl, { waitUntil: 'networkidle0' })
  await page.evaluate(() => document.fonts.ready)

  const checks = []

  const caps = await page.evaluate(async () => {
    const encoder = typeof VideoEncoder !== 'undefined'
    const check = async (codec) => {
      if (!encoder) return false
      const result = await VideoEncoder.isConfigSupported({ codec, width: 960, height: 540, bitrate: 6000000, framerate: 30 })
      return Boolean(result.supported)
    }
    return { encoder, avc: await check('avc1.4d0028'), vp9: await check('vp09.00.10.08') }
  })
  checks.push(check('webcodecs encoder present', caps.encoder, caps))

  const mp4 = await page.evaluate(() => window.__motif.exportTest({ fps: 30, duration: 2000, format: 'mp4', scale: 0.5 }))
  fs.writeFileSync(path.join(outDir, 'motif.mp4'), Buffer.from(mp4.b64, 'base64'))
  checks.push(check('mp4 export produced frames', mp4.frames === 60 && mp4.bytes > 10000, { frames: mp4.frames, bytes: mp4.bytes, renderMs: mp4.renderMs }))
  checks.push(check('mp4 export is 960x540', mp4.width === 960 && mp4.height === 540, { width: mp4.width, height: mp4.height }))

  const webm = await page.evaluate(() => window.__motif.exportTest({ fps: 30, duration: 1000, format: 'webm', scale: 0.5 }))
  fs.writeFileSync(path.join(outDir, 'motif.webm'), Buffer.from(webm.b64, 'base64'))
  checks.push(
    check('webm export produced frames plus one duration pad', webm.frames === 31 && webm.bytes > 10000, {
      frames: webm.frames,
      bytes: webm.bytes,
      renderMs: webm.renderMs
    })
  )
  delete mp4.b64
  delete webm.b64

  const fallback = await page.evaluate(() => window.__motif.exportFallbackTest())
  fs.writeFileSync(path.join(outDir, 'motif-fallback.webm'), Buffer.from(fallback.b64, 'base64'))
  checks.push(
    check('MediaRecorder fallback writes a file', fallback.path === 'mediarecorder' && fallback.bytes > 5000, {
      path: fallback.path,
      bytes: fallback.bytes,
      frames: fallback.frames
    })
  )
  delete fallback.b64

  const savedAt = await page.evaluate(() => window.__motif.save())
  const projectId = await page.evaluate(() => window.__motif.project().id)
  const projects = await page.evaluate(() => window.__motif.projects())
  checks.push(check('project saved to IndexedDB', projects.some((p) => p.id === projectId), { savedAt, count: projects.length }))

  const before = await page.evaluate(() => {
    const id = window.__motif.selectByName('Title')
    const layer = window.__motif.project().layers.find((l) => l.name === 'Title')
    return { id, x: window.__motif.readProp(layer.id, 'x') }
  })
  await page.evaluate((id) => window.__motif.setProp(id, 'x', 640), before.id)
  const mutated = await page.evaluate((id) => window.__motif.readProp(id, 'x'), before.id)
  const opened = await page.evaluate((id) => window.__motif.open(id), projectId)
  const restored = await page.evaluate((id) => window.__motif.readProp(id, 'x'), before.id)
  checks.push(check('edit then load restores saved value', mutated === 640 && Math.abs(restored - before.x) < 0.001, { before: before.x, mutated, restored, opened }))

  const history0 = await page.evaluate(() => window.__motif.history())
  await page.evaluate((id) => window.__motif.setProp(id, 'x', 999), before.id)
  const afterSet = await page.evaluate((id) => window.__motif.readProp(id, 'x'), before.id)
  await page.evaluate(() => window.__motif.undo())
  const afterUndo = await page.evaluate((id) => window.__motif.readProp(id, 'x'), before.id)
  await page.evaluate(() => window.__motif.redo())
  const afterRedo = await page.evaluate((id) => window.__motif.readProp(id, 'x'), before.id)
  checks.push(
    check('undo and redo restore property values', afterSet === 999 && Math.abs(afterUndo - before.x) < 0.001 && afterRedo === 999, {
      history0,
      afterSet,
      afterUndo,
      afterRedo
    })
  )

  const keysBefore = await page.evaluate(() => window.__motif.keyframeCount())
  await page.evaluate((id) => {
    window.__motif.setTime(2500)
    window.__motif.toggleKeyframe(id, 'rotation')
  }, before.id)
  const keysAfter = await page.evaluate(() => window.__motif.keyframeCount())
  await page.evaluate(() => window.__motif.undo())
  const keysUndone = await page.evaluate(() => window.__motif.keyframeCount())
  checks.push(check('keyframe toggle adds and undo removes it', keysAfter === keysBefore + 1 && keysUndone === keysBefore, { keysBefore, keysAfter, keysUndone }))

  const audioInput = (await page.$$('input[type=file]'))[1]
  await audioInput.uploadFile(path.join(outDir, 'tone.wav'))
  await sleep(1500)
  const audioState = await page.evaluate(() => {
    const project = window.__motif.project()
    return {
      clips: (project.audio ?? []).length,
      assets: project.assets.filter((a) => a.kind === 'audio').length,
      duration: project.audio?.[0]?.duration ?? 0
    }
  })
  checks.push(check('audio import creates a clip and an asset', audioState.clips === 1 && audioState.assets === 1, audioState))

  const withAudio = await page.evaluate(() => window.__motif.exportCurrent({ format: 'webm', scale: 0.5 }))
  const audioPath = path.join(outDir, 'motif-audio.webm')
  fs.writeFileSync(audioPath, Buffer.from(withAudio.b64, 'base64'))
  delete withAudio.b64
  const probe = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,sample_rate,channels', '-of', 'json', audioPath], {
      encoding: 'utf8'
    })
  )
  const audioStream = probe.streams.find((s) => s.codec_type === 'audio')
  checks.push(
    check('webm export carries an opus audio stream', Boolean(audioStream) && audioStream.codec_name === 'opus', {
      audioStream: audioStream ?? null,
      audioIncluded: withAudio.audioIncluded
    })
  )
  const durationProbe = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', audioPath], { encoding: 'utf8' })
  )
  const webmDuration = Number(durationProbe.format.duration)
  checks.push(
    check('webm duration matches the sequence', Math.abs(webmDuration - 4) < 0.05, {
      webmDuration,
      expected: 4,
      frames: withAudio.frames
    })
  )

  const volume = spawnSync('ffmpeg', ['-v', 'info', '-i', audioPath, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' })
  const meanMatch = /mean_volume:\s*(-?[0-9.]+) dB/.exec(volume.stderr || '')
  const meanVolume = meanMatch ? Number(meanMatch[1]) : null
  checks.push(
    check('exported audio is not silence', meanVolume !== null && meanVolume > -45, {
      meanVolume,
      measured: Boolean(meanMatch)
    })
  )

  const input = await page.$('input[type=file]')
  await input.uploadFile(path.join(outDir, 'probe.png'))
  await sleep(1200)
  const imported = await page.evaluate(() => {
    const project = window.__motif.project()
    const canvas = document.querySelector('.stage-canvas')
    const ctx = canvas.getContext('2d')
    const pixel = ctx.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data
    return {
      assets: project.assets.filter((a) => (a.kind ?? 'image') === 'image').length,
      imageLayers: project.layers.filter((l) => l.kind === 'image').length,
      pixel: [pixel[0], pixel[1], pixel[2]]
    }
  })
  checks.push(
    check('image import adds an asset and a layer', imported.assets === 1 && imported.imageLayers === 1, imported)
  )
  checks.push(
    check('imported image reaches the stage canvas', imported.pixel[0] > 200 && imported.pixel[2] > 150 && imported.pixel[1] < 60, {
      pixel: imported.pixel
    })
  )

  await page.evaluate(() => window.__motif.save())
  await page.reload({ waitUntil: 'networkidle0' })
  const reloaded = await page.evaluate(async (id) => {
    const opened = await window.__motif.open(id)
    const project = window.__motif.project()
    return {
      opened,
      assets: project.assets.filter((a) => (a.kind ?? 'image') === 'image').length,
      imageLayers: project.layers.filter((l) => l.kind === 'image').length,
      audioClips: (project.audio ?? []).length
    }
  }, projectId)
  checks.push(check('project and imported asset survive a reload', reloaded.assets === 1 && reloaded.imageLayers === 1, reloaded))

  await page.screenshot({ path: path.join(outDir, 'editor-1440.png') })
  await page.setViewport({ width: 390, height: 844 })
  await sleep(400)
  await page.screenshot({ path: path.join(outDir, 'editor-390.png') })

  await browser.close()
  const summary = {
    caps,
    mp4,
    webm,
    checks,
    passed: checks.filter((c) => c.pass).length,
    total: checks.length,
    errors
  }
  console.log(JSON.stringify(summary, null, 2))
  if (checks.some((c) => !c.pass)) process.exitCode = 1
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => server && server.kill())
