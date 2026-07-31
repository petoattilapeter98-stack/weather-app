# Single region for the whole stack. Hardcoded rather than a variable so it
# cannot drift out of step with the backend region in versions.tf, which is a
# literal because backend blocks cannot reference variables.
provider "aws" {
  region = "us-west-2"

  default_tags {
    tags = var.tags
  }
}

# NOT a second region for the stack — a hard AWS constraint. CloudFront reads
# ACM certificates only from us-east-1; a cert ARN from anywhere else is
# rejected with InvalidViewerCertificate. Nothing but aws_acm_certificate and
# its validation may use this alias. See dns.tf.
provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"

  default_tags {
    tags = var.tags
  }
}

data "aws_caller_identity" "current" {}
