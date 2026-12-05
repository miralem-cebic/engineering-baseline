# MongoDB Atlas as code (Terraform provider mongodb/mongodbatlas). Values in var.* come from the deployment, not from
# the repository. The comments name the rules each block serves.

# Only the app's own egress range may connect, never 0.0.0.0/0 (MONGO-007). Prefer a private endpoint where the
# platform offers one.
resource "mongodbatlas_project_ip_access_list" "app" {
  project_id = var.atlas_project_id
  cidr_block = var.app_egress_cidr
  comment    = "app egress"
}

# The application user reads and writes its own database on its own cluster, nothing else (MONGO-008).
resource "mongodbatlas_database_user" "app" {
  project_id         = var.atlas_project_id
  auth_database_name = "admin"
  username           = "app"
  password           = var.app_db_password

  roles {
    role_name     = "readWrite"
    database_name = "app"
  }

  scopes {
    name = var.cluster_name
    type = "CLUSTER"
  }
}

# On the cluster (mongodbatlas_advanced_cluster), set in its advanced_configuration:
#   javascript_enabled           = false     (MONGO-003)
#   minimum_enabled_tls_protocol = "TLS1_2"  (MONGO-006)

variable "atlas_project_id" {
  type = string
}

variable "app_egress_cidr" {
  type = string
}

variable "cluster_name" {
  type = string
}

variable "app_db_password" {
  type      = string
  sensitive = true
}
