# Working in `infra/`

Terraform for hosting the static site in `../weather-app-project/public/`.

## Standing constraints

- **Never run `terraform apply`.** Run `plan`, show the diff, and stop. Applying is the
  operator's call.
- **Region is `us-west-2`**, hardcoded in `providers.tf` and `versions.tf`. Do not reintroduce
  a region variable — the backend block cannot reference one, so a variable lets the resources
  and the state bucket drift into different regions.
- **The `aws.us_east_1` alias is for the ACM certificate and nothing else.** CloudFront reads
  certs only from `us-east-1` and fails with `InvalidViewerCertificate` otherwise, so this is
  forced, not stylistic. Do not attach any other resource to that alias, and do not "fix" it
  by moving the cert.
- **The origin bucket stays private.** Access is via CloudFront OAC only. Do not enable S3
  website hosting or public-read ACLs.
- **No long-lived AWS keys.** Deploy auth is GitHub OIDC (`deploy-iam.tf`).
- `terraform.tfvars`, `backend.hcl`, and `*.tfstate` are gitignored and must stay that way.
  `.terraform.lock.hcl` **is** committed.

## Before proposing a change

Run, and expect all three clean:

```bash
terraform fmt -recursive
terraform init -backend=false
terraform validate
```

`validate` works without AWS credentials. `plan` does not.

## Gotchas that have already bitten

- **Never create an `aws_route53_zone`, for the site domain or its parent.** Route 53 Registrar
  already made one and the domain is delegated to it. A second zone for the same name gets
  different nameservers, so the ACM validation CNAME written into it never resolves publicly and
  `aws_acm_certificate_validation` hangs until it times out. This cost a failed apply once.
  The zone is an input: `var.hosted_zone_id`, selected by id because a by-name lookup is
  ambiguous whenever a duplicate exists.

- **`domain_name` is the FQDN, `hosted_zone_id` is the parent zone.** The site serves from
  `weather.wisebeers.com`, whose records live in the `wisebeers.com` zone. Do not add a zone for
  the subdomain — without an NS delegation from the parent nothing in it resolves, which is the
  previous point one level down. The apex is deliberately unused by this stack; do not point it
  at the distribution. When checking delegation, `dig NS` the parent — the subdomain has no NS
  records of its own and an empty answer there is correct.

- The CSP in `cdn.tf` must keep `connect-src https://api.open-meteo.com` — that is the API the
  page fetches from in `../weather-app-project/public/scripts/weather-api.js`. Dropping it
  breaks the site silently in the browser console.
- The site has no build step and no content hashing in filenames, so every deploy needs a
  CloudFront invalidation. Cache policy alone will serve stale files.
- This directory is deliberately **not** spec-kit managed. Do not add `specs/` here; record
  decisions in `README.md`.
