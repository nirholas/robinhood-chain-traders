import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadFleetConfig } from '../../src/framework/config.js'
import { loadDotEnv } from '../../src/framework/load-env.js'

const KEY = `0x${'1'.repeat(64)}`

describe('loadFleetConfig', () => {
  const saved = { ...process.env }

  beforeEach(() => {
    for (const name of [
      'HOOD_TRADERS_LIVE',
      'ROBINHOOD_CHAIN_PRIVATE_KEY',
      'HOOD_STOCK_TOKEN_ELIGIBLE',
      'FLEET_MAX_DAILY_SPEND_USDG',
      'DASHBOARD_PORT',
      'AGENT_MAX_POSITION_USDG',
    ]) {
      delete process.env[name]
    }
  })

  afterEach(() => {
    for (const name of Object.keys(process.env)) delete process.env[name]
    Object.assign(process.env, saved)
  })

  it('reads every setting from the env object it is given, not only from process.env', () => {
    const config = loadFleetConfig({
      HOOD_TRADERS_LIVE: '1',
      ROBINHOOD_CHAIN_PRIVATE_KEY: KEY,
      HOOD_STOCK_TOKEN_ELIGIBLE: 'true',
      FLEET_MAX_DAILY_SPEND_USDG: '75',
      DASHBOARD_PORT: '4999',
      AGENT_MAX_POSITION_USDG: '12',
    })
    expect(config.mode).toBe('live')
    expect(config.stockTokenEligible).toBe(true)
    expect(config.fleetMaxDailySpendUsdg).toBe(75)
    expect(config.dashboardPort).toBe(4999)
    expect(config.defaultLimits.maxPositionUsdg).toBe(12)
  })

  it('stays in paper mode with no env at all', () => {
    const config = loadFleetConfig({})
    expect(config.mode).toBe('paper')
    expect(config.fleetMaxDailySpendUsdg).toBe(250)
    expect(config.dashboardPort).toBe(4670)
  })
})

describe('loadDotEnv', () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'hood-traders-env-'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('fills in values from the .env file so the documented cp .env.example .env step takes effect', () => {
    const file = join(dir, '.env')
    writeFileSync(file, 'HOOD_NETWORK=testnet\nDASHBOARD_PORT=4999\n')
    const env: NodeJS.ProcessEnv = {}
    expect(loadDotEnv(file, env)).toBe(true)
    expect(loadFleetConfig(env).network).toBe('testnet')
    expect(loadFleetConfig(env).dashboardPort).toBe(4999)
  })

  it('lets a variable already in the environment win over the file', () => {
    const file = join(dir, '.env')
    writeFileSync(file, 'HOOD_NETWORK=testnet\n')
    const env: NodeJS.ProcessEnv = { HOOD_NETWORK: 'mainnet' }
    loadDotEnv(file, env)
    expect(env.HOOD_NETWORK).toBe('mainnet')
  })

  it('does nothing when there is no .env file', () => {
    const env: NodeJS.ProcessEnv = {}
    expect(loadDotEnv(join(dir, 'missing.env'), env)).toBe(false)
    expect(env).toEqual({})
  })
})
