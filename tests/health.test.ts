import { describe, expect, it } from "vitest";
import request from 'supertest'
import { pino } from 'pino'
import { createApp } from '../src/http/app.js'

describe("GET /v1/health", ()=>{
    it("returns 200 OK with { status: 'ok' }", async()=>{
        const silentLogger = pino({level: 'silent'})
        const app = createApp(silentLogger)

        const response = await request(app).get('/v1/health')

        expect(response.status).toBe(200)
        expect(response.headers["content-type"]).toMatch(/application\/json/)
        expect(response.body).toEqual({status: 'ok'})
    })
})