terraform {
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # Partial configuration: the state bucket name depends on the AWS account and
  # cannot be interpolated here, so it is supplied at init time.
  #   terraform init -backend-config=backend.hcl
  # See README.md for the two commands that create the bucket.
  #
  # The region below must match the provider region in providers.tf. Backend
  # blocks cannot reference variables, which is why both are literals.
  backend "s3" {
    key          = "weather-app/terraform.tfstate"
    region       = "us-west-2"
    encrypt      = true
    use_lockfile = true
  }
}
