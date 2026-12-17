
# Wholesale of Oklahoma

## Project layout

- `frontend/` contains the React/Vite storefront and static assets.
- `backend/` contains the Express app, API routes, services, repositories, and database migrations.
- `shared/` contains types and catalog data used by both applications.
- `api/index.ts` is the Vercel serverless adapter; it forwards API requests to the Express app.
- `scripts/`, `tests/`, `data/`, and `storage/` remain at the repository root for existing tooling and runtime data paths.

The root `package.json` manages the frontend, backend, and shared workspaces. Run `npm run dev`, `npm run build`, `npm start`, `npm run lint`, and `npm test` from the repository root.

For AWS deployment, build the frontend from the repository root with `npm run build` and publish `frontend/dist` through Amplify. Deploy the Express app from the repository root using the root workspace dependencies; its entry point is `backend/src/app.ts`. Configure the RDS PostgreSQL connection and other secrets as backend environment variables, not in the frontend.

### Elastic Beanstalk backend

Use the Node.js platform and deploy a source bundle with the repository root `package.json`, lockfile, workspace manifests, backend, and shared code. Elastic Beanstalk uses `npm start`, which runs the Express app and listens on its `PORT` environment variable. Install workspace production dependencies; `tsx` is required at runtime. The API health endpoint is `/api/health`.

The application still requires staging-specific secrets, private RDS connectivity and migrations, S3 permissions, and frontend-to-API routing before it is ready to deploy. A green Beanstalk sample application does not verify these integrations.

#### API documentation

The backend serves Swagger UI at `/api/docs/` and its OpenAPI document at `/api/openapi.json`. Both are publicly accessible in every environment. The documented `/api` paths include route aliases; some request and response schemas are generic, so consult the route implementation for complete details.

Use the **Authorize** button for an admin key or session token when needed. A logged-in browser also sends its session cookie. The documentation does not bypass API authorization. **Try it out sends real requests**, including destructive administrative actions, to the current environment.

The OpenAPI definitions are maintained in `backend/src/routes/openapi.ts`; update them when routes change. The route coverage test checks for missing or stale paths and authentication middleware.

#### Staging CI/CD

The GitHub Actions staging workflow runs `npm ci`, type checking, tests, and the frontend build on pushes and pull requests. After a successful push to `develop`, it runs the SQL migrations on the existing Beanstalk instance through Systems Manager, deploys the committed backend source bundle to `wholesale-api-staging`, waits for the selected version and API health, and then uploads the built frontend to the `staging` branch of Amplify app `dc1khedep2wtw`. Deployments are serialized; a queued run that is no longer the latest `develop` commit fails rather than deploying an older version. Production is not configured by this workflow.

Before enabling it, a repository administrator must:

1. Configure an AWS OIDC role trusted only by `repo:manmal021/wholesale-of-oklahoma:ref:refs/heads/develop` with audience `sts.amazonaws.com`. Give it access only to the staging Beanstalk application and environment, its source-bundle S3 prefix, and the staging Amplify branch and jobs. Do not grant the role database credentials. Protect `develop` and review workflow changes: code merged to that branch can assume this role.
2. Set repository Actions variables `STAGING_DEPLOY_ROLE_ARN`, `STAGING_DEPLOY_BUCKET` (the existing Beanstalk source-bundle bucket), `STAGING_MIGRATION_USERNAME_PARAMETER`, and `STAGING_MIGRATION_PASSWORD_PARAMETER`. The bucket must be in `us-east-2`, and Beanstalk must be able to read `deployments/backend/*`. The deploy role needs write access to that prefix, EC2 instance discovery, Systems Manager send-command permissions, and Beanstalk/Amplify deployment permissions. Version bundles remain in S3; configure an appropriate lifecycle policy separately.
3. Configure and verify Amplify's API reverse proxy and SPA rewrites before using the frontend. The frontend uses same-origin `/api` requests. Verify sessions, cookies, uploads, and routing end to end; a successful Amplify deployment alone does not establish these integrations.
4. Merge the staging-ready commits and this workflow into `develop`. No deployment happens from `feature-cart`, and a workflow does not exist on `develop` until merged. The first deployment requires the role and variables above to be set.

Create a dedicated PostgreSQL migration login, such as `woo_migration`, with only the privileges needed to create/alter tables and write `woo_schema_migrations`. Store its username and password as separate SecureStrings in Parameter Store, for example `/wholesale/staging/db/migration/username` and `/wholesale/staging/db/migration/password`. Grant `wholesale-staging-ec2-role` only `ssm:GetParameter` on those two parameters. Do not grant that role or the Beanstalk application login master or schema-owner access.

When `develop` is updated, the workflow downloads the same committed source bundle to the staging instance, reads the migration username/password from Parameter Store, and runs `npm ci --omit=dev --ignore-scripts` plus `npm run db:migrate`. The migration runner runs each new SQL file once and records its filename in `woo_schema_migrations`; it does not edit or rerun already-applied migrations. A failed migration stops the backend and frontend deployments. Back up RDS before data-changing migrations and add new numbered SQL migration files rather than editing applied files.

#### Single-instance staging HTTPS

The `.platform/` hooks provide opt-in nginx and Let's Encrypt configuration for `staging-api.wholesaleofoklahoma.com` on the Node.js Amazon Linux 2023 platform. They do not configure HTTPS for production or load-balanced environments. Include the hidden `.platform/` directory in the root of the Beanstalk source bundle.

Before deploying, configure these **plain text environment properties** in the staging Beanstalk environment:

- `WOO_STAGING_HTTPS_ENABLED=true`
- `WOO_HTTPS_EMAIL`: an email address for the Let's Encrypt account. Setting the flag authorizes automated certificate requests and accepts the [Let's Encrypt subscriber agreement](https://letsencrypt.org/repository/). Do not commit the email or any private keys.

The instance needs outbound access to install Certbot and contact Let's Encrypt. Its security group must allow inbound ports 80 and 443, and public DNS for the staging hostname must resolve only to this environment. The DNS CAA policy must allow Let's Encrypt.

The hooks restore nginx configuration on application and configuration deployments, enable Certbot's renewal timer, and reload nginx after renewal. On a replacement instance, certificate setup checks that the public HTTP challenge reaches that instance before requesting a certificate; it retries every 15 minutes if DNS has not switched or issuance fails. Requests to other HTTP paths redirect to HTTPS rather than reaching the application in plaintext. HTTPS can be unavailable until DNS propagates and issuance succeeds; single-instance replacement is not zero-downtime. Repeated replacements can also hit Let's Encrypt rate limits.

After deployment, check the Beanstalk deployment logs and verify `https://staging-api.wholesaleofoklahoma.com/` and the HTTP-to-HTTPS redirect. On the instance, `systemctl status woo-staging-https.timer certbot-renew.timer` and `journalctl -u woo-staging-https.service -n 100 --no-pager` help diagnose issuance; `sudo certbot renew --dry-run --run-deploy-hooks` tests renewal. Verify again after a configuration deployment and a planned instance replacement before relying on this setup. A failed deployment can leave the setup timer stopped; resolve the deployment failure and redeploy.

#### Staging RDS and manual migrations

The staging instance connects to private RDS using TLS with server hostname and CA verification. Include `certs/global-bundle.pem` in the source bundle and use the actual RDS endpoint, not an IP address or DNS alias. The RDS security group must allow port 5432 from the Beanstalk instance's security group.

Configure these Beanstalk runtime environment variables:

- `WOO_RDS_HOST`: the RDS instance endpoint.
- `WOO_RDS_DATABASE`: `wholesale_staging`.
- `WOO_RDS_PORT`: `5432` (optional).
- `WOO_RDS_USERNAME`: the dedicated application database login, configured as plain text.
- `WOO_RDS_PASSWORD`: reference a Systems Manager Parameter Store **SecureString** using the Beanstalk **SSM Parameter Store** source. The EC2 instance role needs `ssm:GetParameter` for that parameter and, for a customer-managed KMS key, `kms:Decrypt`.

Do not grant the application access to the RDS-managed master secret. Setting any `WOO_RDS_*` variable selects RDS mode and requires the host, database, username, and password, even if `DATABASE_URL` or Vercel `PGHOST` is also present. `WOO_RDS_CA_FILE` optionally overrides the bundled CA file; certificate verification cannot be disabled in RDS mode. Beanstalk retrieves secret values during bootstrapping; after changing the application password in both PostgreSQL and Parameter Store, refresh the environment as described in the [AWS documentation](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/AWSHowTo.secrets.env-vars.html#AWSHowTo.secrets.rotating-secrets).

Run migrations **manually**, before starting a new backend version, from a private-network host with this source bundle and production npm dependencies. Use a separate migration/owner credential with schema-change privileges; never put it in the application's environment or source bundle. Supply `WOO_RDS_*` settings to that process securely, run `npm run db:check` and `npm run db:migrate`, and then remove its temporary credentials. Migrations are tracked in `woo_schema_migrations` and are not run automatically during deployment. Back up existing data and stop the backend before schema changes; migration `003` transforms and removes legacy columns.

Give the app login `CONNECT` on the database, `USAGE` on the schema, and the required `SELECT`, `INSERT`, `UPDATE`, and `DELETE` table privileges, plus sequence privileges where needed. Set default privileges for the role that creates future migration objects. Do not grant the app schema creation privileges or write access to `woo_schema_migrations`; review existing `PUBLIC` privileges, which can differ by PostgreSQL version. Confirm privileges on the actual database before deployment.

## Persistence

PostgreSQL is the runtime source of truth for applications, customers, users, orders, inventory overrides, settings, security tokens, document metadata, and audit logs. Business records are held in typed relational columns and child tables; runtime writes update only changed records and never rewrite the whole database. The server requires a PostgreSQL connection configuration; it will not silently fall back to JSON files.

1. Copy `.env.example` to `.env`.
2. Start local PostgreSQL with `docker compose up -d postgres`.
3. Run `npm run db:check` to verify connectivity.
4. Run `npm run db:migrate` to create the PostgreSQL schema.
5. To carry over existing file-backed data, run `npm run db:import-json`. The importer backs up `storage/database_state.json` (or `data/seed_database_state.json` if no runtime file exists) before importing. To create a separate backup without importing, run `npm run db:backup-json`.
6. If `storage/documents/document-index.json` exists, run `npm run db:import-legacy-documents` to import its metadata. When `S3_BUCKET` is configured, this command also uploads the indexed private blobs using the AWS credential chain.

The JSON importer is transactional and refuses to import over existing application records. Its backup step must succeed before import begins. Backups are saved under `storage/backups/` with restricted file permissions and contain sensitive customer information: keep them private and out of version control.

Attachments are stored privately outside the public web root. Local development writes blob files under `storage/documents` and persists metadata in PostgreSQL. Production must set `AWS_REGION` and `S3_BUCKET`; the AWS SDK uses the hosting environment's IAM role/default credential chain (never configure credentials in source). S3 objects are encrypted at rest and downloads continue to require admin authorization.

`npm test` uses the test adapter by default and does not connect to `DATABASE_URL`. Its JSON-backed fixtures are copied into a private temporary directory so the test suite cannot overwrite local development data. To run the suite against PostgreSQL, set `WOO_TEST_DATABASE_URL` to a dedicated disposable test database; when `WOO_TEST_MODE=true`, the application uses only that URL and never falls back to `DATABASE_URL`.
