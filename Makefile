SHELL := /bin/sh

# Default target
.PHONY: help
help:
	@echo "Targets:"
	@echo "  env                 - Show Node and npm versions"
	@echo "  install             - npm install"
	@echo "  ci                  - npm ci (uses package-lock.json)"
	@echo "  audit               - Run npm audit and fail on vulnerabilities (moderate+)"
	@echo "  verify-security     - Run npm run security:verify to ensure safety"
	@echo "  clean               - Run npm run clean to ensure no old files are kept"
	@echo "  build-web           - Build frontend (Vite)"
	@echo "  build-server        - Build backend (esbuild)"
	@echo "  build               - npm run build (web + server)"
	@echo "  rebuild-native      - Rebuild native deps for Electron (better-sqlite3)"
	@echo "  electron-build-win  - Secure Windows build (runs checks first)"

.PHONY: clean
clean:
	@echo "🧹 Cleaning all local caches and builds."
	@npm run clean:build

.PHONY: env
env:
	@echo "Node: $$(node -v)"
	@echo "npm:  $$(npm -v || echo 'npm error')"

.PHONY: install
install:
	@npm install

.PHONY: ci
ci:
	@npm ci

.PHONY: audit
audit:
	@echo "Running security audit (moderate+ severity)..."
	@npm audit --audit-level=moderate

.PHONY: verify-security
verify-security:
	@npm run security:verify

.PHONY: build-web
build-web:
	@npx vite build

# build-server removed - no server needed for Electron app

.PHONY: build
build:
	@npm run build

.PHONY: rebuild-native
rebuild-native:
	@echo "Rebuilding native dependencies for Electron..."
	@npx @electron/rebuild -f -w better-sqlite3

.PHONY: ensure-install
ensure-install:
	@node -e "const fs=require('fs'); if(!fs.existsSync('package-lock.json')) { console.log('🔐 missing package-lock.json — generating...'); require('child_process').execSync('npm i --package-lock-only', {stdio:'inherit'}); }"
	@node -e "const fs=require('fs'); if(!fs.existsSync('node_modules')) { console.log('📦 missing node_modules — downloading...'); require('child_process').execSync('npm install', {stdio:'inherit'}); }"

.PHONY: electron-build-win
electron-build-win: ensure-install audit verify-security build rebuild-native
	@echo "All checks passed. Building Windows artifacts..."
	@npx electron-builder --win