# Infrastructure

Terraform for hosting [`weather-app-project/public/`](../weather-app-project/public/) — a
14-file, 132 KB static site with no build step — on a custom domain over HTTPS.

```
Route 53 (A + AAAA alias for weather.wisebeers.com, in the wisebeers.com zone)
   └── CloudFront  ── OAC ──▶  S3 bucket (private)
         └── ACM cert (us-east-1)
```

Everything lives in `us-west-2` except the certificate. Running cost is about **$0.50/month**:
the Route 53 hosted zone is the only guaranteed line item, since a few MB in S3 and this
traffic level round to nothing. The domain registration is separate and billed by your
registrar.

> If your AWS account was created from mid-2025 onward it is on the credit-based free tier
> rather than the old always-free monthly allowances. Worst case CloudFront adds cents at this
> volume, but check your billing console rather than trusting the number above.

## Decision record

**Why CloudFront and not plain S3 website hosting.** S3's website endpoint cannot serve HTTPS
on a custom domain. That is disqualifying, and it is the entire reason there is a CDN in a
stack that does not otherwise need one. The bucket is private with
`BucketOwnerEnforced` ownership and all four public-access blocks on; CloudFront reaches it
through an Origin Access Control, and the bucket policy is scoped by `AWS:SourceArn` to this
one distribution.

**Why the certificate is in `us-east-1` when everything else is `us-west-2`.** This is not a
design choice and cannot be changed: CloudFront reads ACM certificates only from `us-east-1`,
and rejects a cert ARN from any other region at apply time with `InvalidViewerCertificate`.
The `aws.us_east_1` alias in `providers.tf` exists solely for `aws_acm_certificate` and its
validation; nothing else may use it. The stack is otherwise single-region — the region is a
literal in `providers.tf` and `versions.tf` rather than a variable, so the provider and the
state backend cannot drift apart.

**Why the hosted zone is an input rather than a Terraform-managed resource.** Route 53
Registrar creates a hosted zone when you register a domain and delegates the domain to *that*
zone. Nothing stops you creating a second zone with the same name, but it gets a different set
of nameservers that no one on the internet points at — so records written into it, including
the ACM validation CNAME, never resolve, and `aws_acm_certificate_validation` hangs until it
times out. The zone is therefore selected by `hosted_zone_id`, by id rather than by name
because a name lookup is ambiguous while a duplicate zone exists.

**Why the site is a subdomain served from the parent zone.** `domain_name` is
`weather.wisebeers.com`, but `hosted_zone_id` is the zone for `wisebeers.com`, which is where
the subdomain's A, AAAA and validation records are written. A subdomain does not need its own
zone, and giving it one is the trap above one level down: the new zone would need an NS
delegation from the parent before anything in it resolved. The apex is left free — it has no
records from this stack and does not serve the site.

Sanity check before applying — these two must agree, and the `dig` is on the **parent** domain,
since a subdomain that is not separately delegated has no NS records of its own:

```bash
dig +short NS wisebeers.com
aws route53 get-hosted-zone --id "$(terraform output -raw ...)" --query 'DelegationSet.NameServers'
```

**Why a strict CSP.** `public/index.html` has no inline `<script>` or `<style>` — one
`src`-based module tag and that is all — so nothing needs `unsafe-inline`. The only non-`self`
allowances are two `connect-src` hosts, both Open-Meteo:

- `https://api.open-meteo.com` — the forecast, fetched by `public/scripts/weather-api.js`.
  Remove it and the page loads but never shows weather.
- `https://geocoding-api.open-meteo.com` — the city search, fetched by
  `public/scripts/geocode.js`. Remove it and the forecast still works but no search ever
  returns a result.

**Why the geocoding host is listed separately.** It is a different origin, so the forecast
allowance does not cover it — and there is no endpoint on the permitted host that would avoid
the need (`api.open-meteo.com/v1/search` returns 404, checked 2026-08-07). The trap worth
knowing: the local dev server (`npm run serve`) sends no CSP at all, so a search feature built
without this line works perfectly in development and fails for every visitor in production,
with the only evidence a console message nobody is watching. That is why this allowance ships
and applies *before* the application code that depends on it, rather than alongside it. Verify
with `curl -sI https://weather.wisebeers.com/ | grep -i content-security-policy`.

**Why every deploy invalidates.** The site has no bundler and no content hashing, so
`styles/theme.css` keeps its name across releases. CloudFront's `CachingOptimized` policy
would happily serve the old one. The invalidation in the deploy step is what makes a release
visible; the first 1,000 paths per month are free.

**Why no spec-kit here.** The app is spec-driven because its requirements are ambiguous. A
static-hosting stack is a solved problem with one obvious shape, and `terraform plan` is a
better correctness check than a written spec. This section is the substitute.

## First-time setup

**1. Bootstrap the state bucket.** The config stores its state in S3, and that bucket cannot
create itself, so it is made by hand once. Locking uses the S3 native lockfile (Terraform
1.10+), so there is no DynamoDB table.

```bash
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
aws s3api create-bucket --bucket "tata-weather-tfstate-$ACCOUNT" \
  --region us-west-2 --create-bucket-configuration LocationConstraint=us-west-2
aws s3api put-bucket-versioning --bucket "tata-weather-tfstate-$ACCOUNT" \
  --versioning-configuration Status=Enabled
aws s3api put-public-access-block --bucket "tata-weather-tfstate-$ACCOUNT" \
  --public-access-block-configuration \
  "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"
```

**2. Fill in the two local config files.** Both are gitignored.

```bash
cp backend.hcl.example backend.hcl          # set bucket = the name from step 1
cp terraform.tfvars.example terraform.tfvars # set domain_name
```

**3. Apply.**

```bash
terraform init -backend-config=backend.hcl
terraform plan      # ~20 resources to add, nothing to change or destroy
terraform apply
```

`apply` will pause for several minutes on `aws_acm_certificate_validation` and again on the
CloudFront distribution. That is normal.

**4. Confirm delegation.** The `name_servers` output must match what the domain actually
delegates to. If they differ, `hosted_zone_id` points at the wrong zone and certificate
validation will hang. Query the **parent** domain — `dig NS weather.wisebeers.com` returns
nothing, which is correct and not a failure.

```bash
dig +short NS wisebeers.com
terraform output name_servers
```

## Deploying the site

```bash
aws s3 sync ../weather-app-project/public/ "s3://$(terraform output -raw site_bucket)/" --delete
aws cloudfront create-invalidation \
  --distribution-id "$(terraform output -raw cloudfront_distribution_id)" --paths '/*'
```

To do this from CI instead, `terraform output -raw deploy_role_arn` gives a role that
`aws-actions/configure-aws-credentials` can assume via OIDC — no access keys to store. The
trust policy is pinned to `refs/heads/main` of this repo; pushing from any other branch or
repo will be rejected.

## Automated deploys

[`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) does the same thing on every
push to `main` that touches `weather-app-project/public/` — which is what a merged pull request
produces. It authenticates with the OIDC role from `deploy-iam.tf`, so no AWS keys are stored
in GitHub.

It needs three **repository variables** (Settings → Secrets and variables → Actions →
Variables). Variables rather than secrets is correct — these are identifiers, not credentials —
but the repo is public, so they do not belong hardcoded in the workflow:

```bash
cd infra
gh variable set AWS_DEPLOY_ROLE --body "$(terraform output -raw deploy_role_arn)"
gh variable set AWS_S3_BUCKET --body "$(terraform output -raw site_bucket)"
gh variable set AWS_CLOUDFRONT_DISTRIBUTION_ID \
  --body "$(terraform output -raw cloudfront_distribution_id)"
```

The role's trust policy is pinned to `refs/heads/main` of this repo, so a run from any other
branch fails at the authentication step. That is the pin working, not a misconfiguration; to
deploy from a different branch, change `github_deploy_branch` and re-apply.

## Verifying a deploy

```bash
curl -sI https://weather.wisebeers.com      # 200, plus HSTS and CSP headers
curl -sI http://weather.wisebeers.com       # 301 to https
curl -sI "https://$(terraform output -raw site_bucket).s3.us-west-2.amazonaws.com/index.html"
                                            # 403 — the origin is not publicly reachable
```

Then open the site and confirm the forecast renders. A blank forecast with a CSP violation in
the browser console means the `connect-src` allowance was lost.

## Working on this config

Without AWS credentials you can still catch most mistakes:

```bash
terraform fmt -recursive
terraform init -backend=false
terraform validate
```

Commit `.terraform.lock.hcl`. Never commit `terraform.tfvars`, `backend.hcl`, or state.

[`.github/workflows/pr.yml`](../.github/workflows/pr.yml) runs those same three commands
against this directory on every pull request, with `fmt -check` so it reports rather than
rewrites. It stops there: `plan` needs AWS credentials, which no PR workflow gets — a fork's
PR would then be able to read them — and `apply` stays the operator's call. The checks are
advisory and do not block merging.

## Teardown

```bash
aws s3 rm "s3://$(terraform output -raw site_bucket)" --recursive
terraform destroy
```

The versioned origin bucket may need its old object versions purged before it will delete.
The state bucket from step 1 is not managed by Terraform and must be removed by hand.
