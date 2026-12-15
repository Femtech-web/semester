.PHONY: install build-program test test-program test-engine deploy-devnet bootstrap evidence checks web-env dev build-web lifecycle keeper adversarial

install:
	npm install

build-program:
	cd contracts/solana && anchor build

test: test-program test-engine test-web

test-program:
	node --import tsx --test contracts/solana/tests/*.test.ts

test-engine:
	node --import tsx --test packages/semester-engine/test/*.test.ts

test-web:
	node --import tsx --test apps/web/test/*.test.ts

deploy-devnet:
	solana program deploy contracts/solana/target/deploy/allot.so --program-id .secrets/allot-program.json -k .secrets/deployer.json --fee-payer .secrets/deployer.json --upgrade-authority .secrets/deployer.json -u devnet

bootstrap:
	node --import tsx scripts/deploy/devnet-bootstrap.ts

checks:
	node --env-file=.env --import tsx scripts/evidence/contribution-checks.ts && cp docs/results/contribution-checks.json apps/web/src/data/

evidence:
	node --env-file=.env --import tsx scripts/evidence/devnet-run.ts

web-env:
	./scripts/build/web-env.sh

dev: web-env
	npm run dev -w semester-web

build-web: web-env
	npm run build -w semester-web

lifecycle:
	node --env-file=.env --import tsx scripts/evidence/lifecycle.ts

keeper:
	node --import tsx scripts/keeper/keeper.ts

adversarial:
	APP_URL=http://localhost:3210 node --env-file=.env --import tsx scripts/evidence/api-adversarial.ts
