provider "aws" {
  region = var.aws_region

  default_tags {
    tags = local.tags
  }
}

# CloudFront reads ACM certificates only from us-east-1, regardless of where the
# rest of the stack lives. This alias exists solely for the certificate.
provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"

  default_tags {
    tags = local.tags
  }
}

data "aws_caller_identity" "current" {}

locals {
  tags = merge(
    {
      Project   = var.project_name
      ManagedBy = "terraform"
      Source    = "infra/"
    },
    var.tags,
  )
}
