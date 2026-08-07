variable "domain_name" {
  description = "FQDN the site is served from, e.g. weather.tata-weather.example. No default on purpose."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9-]+(\\.[a-z0-9-]+)+$", var.domain_name))
    error_message = "domain_name must be a bare lowercase domain with no scheme, port, or trailing dot."
  }
}

variable "hosted_zone_id" {
  description = <<-EOT
    Id of the EXISTING Route 53 hosted zone that answers for domain_name — the
    one Route 53 Registrar created at registration, not a new one. When
    domain_name is a subdomain this is the PARENT zone; no zone is created for
    the subdomain itself. Find it with:
      aws route53 list-hosted-zones-by-name --dns-name <parent domain>
    and cross-check that its NS record set matches `dig NS <parent domain>`.
    Picking the wrong zone means ACM validation records go somewhere nothing
    resolves.
  EOT
  type        = string

  validation {
    condition     = can(regex("^Z[A-Z0-9]+$", var.hosted_zone_id))
    error_message = "hosted_zone_id must be a bare zone id like Z1D633PJN98FT9, without the /hostedzone/ prefix."
  }
}

variable "project_name" {
  description = "Name prefix for resources. Must be S3-bucket-name safe."
  type        = string
  default     = "tata-weather"

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$", var.project_name))
    error_message = "project_name must be lowercase alphanumeric with hyphens, 3-32 characters."
  }
}

variable "github_repo" {
  description = "owner/repo allowed to assume the deploy role via GitHub OIDC."
  type        = string
  default     = "petoattilapeter98-stack/weather-app"

  validation {
    condition     = can(regex("^[^/]+/[^/]+$", var.github_repo))
    error_message = "github_repo must be in owner/repo form."
  }
}

variable "github_deploy_branch" {
  description = "Only this branch may assume the deploy role."
  type        = string
  default     = "main"
}

variable "github_owner_id" {
  description = <<-EOT
    Numeric GitHub id of the repository owner. GitHub embeds this in the OIDC
    subject claim so that renaming or re-creating a repository cannot be used to
    impersonate it. Find it with: gh api users/<owner> --jq .id
  EOT
  type        = string
  default     = "246699977"
}

variable "github_repository_id" {
  description = <<-EOT
    Numeric GitHub id of the repository. See github_owner_id.
    Find it with: gh api repos/<owner>/<repo> --jq .id
  EOT
  type        = string
  default     = "1317232643"
}

variable "create_github_oidc_provider" {
  description = <<-EOT
    Create the account-wide GitHub OIDC provider. Set to false if the account
    already has one — there can only be a single provider per issuer URL, and a
    second one fails with EntityAlreadyExists.
  EOT
  type        = bool
  default     = true
}

variable "tags" {
  description = <<-EOT
    Applied to every taggable resource in the stack via provider default_tags.
    Setting this in terraform.tfvars replaces the map wholesale rather than
    merging, so repeat these three keys if you add a fourth.
  EOT
  type        = map(string)

  default = {
    Project = "Weather_App"
    Owner   = "Peter_Peto"
    Email   = "petoattilapeter98@gmail.com"
  }
}
