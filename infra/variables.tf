variable "domain_name" {
  description = "Apex domain the site is served from, e.g. tata-weather.example. No default on purpose."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9-]+(\\.[a-z0-9-]+)+$", var.domain_name))
    error_message = "domain_name must be a bare lowercase domain with no scheme, port, or trailing dot."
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

variable "aws_region" {
  description = "Region for everything except the ACM certificate, which is pinned to us-east-1."
  type        = string
  default     = "us-west-2"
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
