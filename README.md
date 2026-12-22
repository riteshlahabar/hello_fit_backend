# HelloFit — Backend API

NestJS 12 REST API on PostgreSQL with Prisma 7: bookings, trainer payouts, coupons, service-area checks and Excel reporting for a fitness booking platform.

**Stack:** NestJS 12 · TypeScript · Prisma 7 · PostgreSQL · JWT · Swagger / OpenAPI · Jest · Supertest

## Overview

The single API behind the HelloFit platform. Four clients run against it: customer and instructor Flutter apps, a React admin panel and a Next.js customer website. It covers the whole booking lifecycle — discovery, serviceability, booking, delivery, payment and payout — along with the administrative surface behind it.

## Features

- Customer, instructor and admin authentication with OTP sign-in and role-based registration
- Service catalogue, bookings and favourites, with service-area (serviceability) checks by address
- Trainer profiles, experience, service locations and payouts
- Coupons, billing, payments and earnings reporting
- Admin surface: customers, trainers, bookings, catalogue, reviews, payments, dashboard and coupons
- Notifications and scheduled background jobs
- Excel export through ExcelJS

## Technical highlights

- Prisma 7 with the PostgreSQL adapter, migrations and a seeding command
- JWT authentication, request throttling via @nestjs/throttler and scheduled work via @nestjs/schedule
- Swagger/OpenAPI documentation generated from the controllers
- Validation and serialisation with class-validator and class-transformer
- Around forty end-to-end smoke suites covering each domain, runnable individually with npm scripts
- Jest plus Supertest for unit and e2e tests; oxlint for linting

## Related repositories

- [`customer_hello_fit_app`](https://github.com/riteshlahabar/customer_hello_fit_app) — Flutter customer app
- [`hello_fit_instructor_app`](https://github.com/riteshlahabar/hello_fit_instructor_app) — Flutter instructor app
- [`hello_fit_admin_panel`](https://github.com/riteshlahabar/hello_fit_admin_panel) — React 19 admin panel
- [`hello_fit_customer_web`](https://github.com/riteshlahabar/hello_fit_customer_web) — Next.js 16 customer website

---

Built with **Claude Code (Claude Max)** as the primary development workflow — agent-driven feature delivery, specification and documentation-first development, AI code review and automated test generation.

**Ritesh Lahabar** — Flutter & Laravel developer, Amravati, India  
[GitHub](https://github.com/riteshlahabar) · [LinkedIn](https://www.linkedin.com/in/ritesh-lahabar-0a674b170)
