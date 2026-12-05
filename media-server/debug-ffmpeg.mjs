import 'dotenv/config'
import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'

const binary = process.env.FFMPEG_PATH
console.log(JSON.stringify({ configured: Boolean(binary), exists: existsSync(binary) }))
const probe = spawn(binary, ['-version'], { stdio: 'ignore', windowsHide: true })
probe.once('error', (error) => console.log(JSON.stringify({ event: 'error', code: error.code, message: error.message })))
probe.once('exit', (code, signal) => console.log(JSON.stringify({ event: 'exit', code, signal })))
