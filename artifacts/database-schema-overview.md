# AI-HUB 平台 Schema 总览

> 从 `packages/database/src/schema.ts` 与 migrations 0001–0056 汇总。共 **83 张表**。
> 命名约定：PK = 主键；UQ = 唯一约束；IDX = 普通索引；FK = 外键；CK = CHECK 约束。
> 所有时间列除特别注明外均为 `timestamptz`。

## 1. 身份与组织（0002 / 0013 / 0015 / 0018 / 0021 / 0028）

| 表 | 主键 | 关键列 | 约束/索引 |
|---|---|---|---|
| `departments` | `department_id varchar(64)` | `parent_department_id`, `source local\|dingtalk`, `status`, `manager_employee_id`, `external_id`, `last_synced_at` | CK `source`；IDX `departments_parent_idx`(parent_department_id)；IDX `departments_manager_idx`(manager_employee_id)；IDX `departments_status_source_idx`(status, source) |
| `employees` | `employee_id varchar(64)` | `display_name`, `status pending_binding\|active\|disabled\|archived`, `primary_department_id` FK→departments, `password_hash varchar(255)`, `employee_number`, `password_reset_required` | CK `status`；UQ partial `idx_employees_employee_number_normalized` on `upper(trim(employee_number))` where not null（0015） |
| `department_memberships` | PK `(employee_id, department_id)` | `is_primary` | FK→employees, departments |
| `roles` | `role_code varchar(64)` | `name`, `permissions jsonb`, `is_system`, `status` | GIN `roles_permissions_gin_idx` on `permissions`（0055） |
| `employee_roles` | PK `(employee_id, role_code)` | — | FK→employees, roles；IDX `employee_roles_role_code_idx`(role_code)（0055） |
| `user_sessions` | `session_id uuid` | `employee_id` FK, `device_label`, `expires_at`, `revoked_at`, `revocation_reason` | ⚠️ session_id 即明文 bearer token（见 findings H1） |
| `password_reset_challenges` | `challenge_id uuid` | `employee_id` FK, `token_hash varchar(128)` UQ, `expires_at`, `consumed_at` | token 哈希存储 ✅ |
| `login_challenges` | `nonce_hash varchar(64)` | `key_id`, `expires_at`, `consumed_at` | IDX `login_challenges_expires_at_idx`（0023） |
| `request_replay_nonces` | `nonce_hash` | `actor_employee_id`, `route`, `expires_at` | IDX `request_replay_nonces_expires_at_idx`（0012） |
| `dingtalk_bindings` | `employee_id` FK→employees | `dingtalk_user_id varchar(128)` UQ | 一人一绑定 |
| `dingtalk_sso_transactions` | `transaction_id uuid` | `state_hash varchar(64)` UQ, `browser_context_binding_hash`, `handoff_token_hash` UQ nullable, `return_to`, `dingtalk_user_id`, `employee_id` FK, `expires_at`, `consumed_at` | 全哈希存储 ✅；IDX `idx_dingtalk_sso_transactions_expires_at`（0015） |
| `dingtalk_sync_runs` | `sync_run_id uuid` | `mode event\|daily\|manual`, `status started\|completed\|failed\|cancelled`, `summary jsonb` | — |
| `identity_sync_run_items` | `sync_run_item_id uuid` | `sync_run_id`, `object_type`, `object_id`, `status`, `processed/success/failure_count`, `retry_of_item_id` | IDX `identity_sync_run_items_run_idx`（0018） |
| `identity_sync_config` | `id boolean`（单行表） | `enabled`, `schedule`, `external_org_id`, `secret_reference` | — |
| `identity_audit_events` | `audit_event_id uuid` | `actor_employee_id`, `event_type`, `subject_employee_id`, `details jsonb` | — |

## 2. Outbox（0001 / 0022 / 0024）

| 表 | 主键 | 关键列 | 约束/索引 |
|---|---|---|---|
| `outbox_events` | `id uuid` | `event_type`, `aggregate_type`, `aggregate_id`, `payload jsonb`, `idempotency_key`, `status pending\|processing\|completed\|failed\|quarantined`, `attempts`, `available_at`, `claimed_by`, `claimed_at`, `last_error varchar(128)`, `completed_at` | UQ `idempotency_key`；IDX `outbox_events_claim_idx`(status, available_at, created_at)；IDX partial `outbox_events_stale_claim_idx`(claimed_at, created_at) where status='processing'（0022） |

## 3. 应用与审核（0003 / 0016 / 0017 / 0019 / 0025 / 0031 / 0033 / 0034 / 0035 / 0037 / 0038 / 0039 / 0041 / 0042 / 0049 / 0055）

| 表 | 主键 | 关键列 | 约束/索引 |
|---|---|---|---|
| `applications` | `application_id uuid` | `owner_employee_id`, `maintainer_employee_id`, `department_id`, `name`, `summary`, `status draft\|in_review\|approved\|published\|withdrawn\|archived`, `current_version_id`, `pending_version_id` | IDX `applications_catalog_status_idx`（0030） |
| `application_maintainers` | （无显式 PK，应加） | `application_id`, `employee_id`, `created_at` | 0049 建 |
| `application_versions` | `application_version_id uuid` | `application_id` FK, `version`, `changelog`, `artifact_key`, `artifact_sha256`, `artifact_signature`, `scan_status pending\|passed\|failed`, `created_by_employee_id` | UQ `(application_id, version)`（0003:60） |
| `application_drafts` | `application_id` | `draft jsonb` | 0033 |
| `application_deliveries` | `delivery_id uuid` | `application_id`, `channel web\|desktop\|mobile\|mini_program`, `entry_url`, `min_client_version`, `enabled`, `configuration jsonb` | IDX `application_deliveries_app_enabled_idx`（0030） |
| `delivery_targets` | `delivery_target_id uuid` | `delivery_id` FK, `kind desktop\|mobile\|miniprogram`, `os`, `platform`, `arch`, `app_id`, `qr_code_asset_id`, `enabled` | IDX `delivery_targets_delivery_id_idx`（0042） |
| `application_delivery_assets` | （复合） | `delivery_id`, `platform`, `asset_id`, `version`, `sort_order` | — |
| `application_assets` | `asset_id uuid` | `application_id`, `application_version_id`, `asset_type icon\|screenshot\|cover\|attachment\|qr\|artifact`, `storage_key`, `sha256`, `scan_status`, `object_etag` | IDX `application_assets_application_idx`（0017）；IDX `application_assets_catalog_idx`（0030） |
| `application_artifact_uploads` | `upload_id uuid` | `application_id`, `uploaded_by_employee_id`, `object_key`, `sha256`, `signature`, `signed`, `part_count`, `upload_status`, `scan_status`, `staging_object_key`, `verification_attempts`, `expires_at`, `completed_at` | IDX `application_artifact_uploads_application_idx`（0019） |
| `application_version_snapshots` | `snapshot_id uuid` | `application_version_id` FK, `payload jsonb` | — |
| `application_validation_checks` | `validation_check_id uuid` | `application_version_id`, `check_code`, `status passed\|safe\|warning\|info\|failed` | — |
| `application_reviews` | `review_id uuid` | `application_id`, `application_version_id`, `reviewer_employee_id`, `application_owner_employee_id`, `decision approve\|reject\|request_changes`, `comment` | UQ `(application_version_id, reviewer_employee_id)`（0055）；IDX `application_reviews_application_created_idx`(application_id, created_at desc)（0055） |
| `application_review_queue` | `review_queue_id uuid` | `application_id`, `application_version_id` UQ, `status available\|claimed\|completed`, `claimed_by_employee_id`, `claimed_at`, `sla_due_at` | IDX `application_review_queue_status_sla_idx`(status, sla_due_at)（0055） |
| `application_audit_events` | `audit_event_id uuid` | `application_id`, `application_version_id`, `actor_employee_id`, `event_type`, `details jsonb` | — |

## 4. 目录与互动（0004 / 0014 / 0026 / 0030 / 0040 / 0043 / 0050 / 0051）

| 表 | 主键 | 关键列 | 约束/索引 |
|---|---|---|---|
| `catalog_categories` | `category_id varchar` | `name`, `sort_order`, `enabled`, `is_hot` | 0050 中文热类 seed |
| `catalog_tags` | `tag_id varchar` | `name`, `enabled` | — |
| `catalog_pending_items` | `item_id uuid` | `application_id`, `kind category\|tag`, `name` | 0051 待审分类/标签 |
| `application_audiences` | `audience_id uuid` | `application_id`, `audience_type all\|department\|employee`, `department_id`, `employee_id`, `include_children` | IDX `application_audiences_application_idx`（0055）；IDX `application_audiences_employee_idx` / `department_idx`（0030） |
| `application_tag_links` | （复合） | `application_id`, `tag_id` | IDX `application_tag_links_app_tag_idx`（0030） |
| `application_catalog_metadata` | `application_id` | `category_id`, `application_type`, `search_name`, `search_summary`, `search_pinyin`, `search_initials`, `recommendation_rank`, `health_status`, `risk_description`, `replacement_application_id` | IDX `catalog_metadata_filter_idx`（0030）；GIN trgm `catalog_search_name/summary/pinyin_trgm`（0043）；B-tree `search_name/pinyin/initials`（0004） |
| `application_catalog_labels` | （复合） | `application_id`, `label` | IDX `application_catalog_labels_app_idx`（0030） |
| `catalog_delivery_actions` | `action_id uuid` | `application_id`, `application_version_id`, `actor_employee_id`, `action_type web_redirect\|package_download\|qr_display`, `idempotency_key`, `status` | IDX `catalog_delivery_actions_application_idx`（0004） |
| `application_likes` | `like_id bigserial` | `application_id`, `employee_id` | UQ `(application_id, employee_id)`（0040）；IDX `application_likes_app_idx`（0030） |
| `application_ratings` | `rating_id uuid` | `application_id`, `application_version_id`, `employee_id`, `stars 1-5`, `body`, `display_anonymously` | UQ `(application_id, employee_id)`（0004:188）；IDX `application_ratings_app_idx`（0030） |
| `application_comments` | `comment_id uuid` | `application_id`, `application_version_id`, `parent_comment_id`, `author_employee_id`, `body`, `display_anonymously`, `comment_kind user\|official`, `hidden_at` | IDX `application_comments_author_created_idx`（0053）；IDX partial `application_comments_parent_idx` where parent_comment_id is not null（0053） |
| `application_reports` | `report_id uuid` | `application_id`, `comment_id`, `reporter_employee_id`, `reason`, `status open\|dismissed\|hidden\|restored` | — |
| `application_feedback` | `feedback_id uuid` | `application_id`, `application_version_id`, `creator_employee_id` FK, `type bug\|suggestion\|content_issue`, `body`, `status`, `assignee_employee_id` FK, `resolution`, `resolved_at` | CK `type`/`status`/`resolution`（0026）；IDX `application_feedback_application_idx`（0020） |

## 5. 需求与创新（0006 / 0007 / 0014 / 0036 / 0045 / 0048）

| 表 | 主键 | 关键列 | 约束/索引 |
|---|---|---|---|
| `ai_demands` | `demand_id uuid` | `requester_employee_id`, `title`, `problem_statement`, `status draft\|pending_review\|rejected\|pending_claim\|claimed\|validating\|pilot\|converted\|closed\|merged`, `audience_type/department/employee`, `display_anonymously`, `priority_score 1.0-5.0`, `confirmed_priority`, `owner_employee_id`, `version int`（乐观锁）, `merged_into_demand_id`, `primary_solution_application_id`, `published_at`, `closed_at` | CK `priority_score between 1.0 and 5.0`（0014）；IDX `ai_demands_status_created_idx`（0006）；IDX `ai_demands_audience_department_idx`（0006） |
| `ai_demand_collaborators` | PK `(demand_id, employee_id, role)` | `role owner\|collaborator\|operator` | UQ partial `ai_demand_collaborators_one_operator_idx` on (demand_id)（0007，每需求仅一个 operator） |
| `ai_demand_comments` | `comment_id uuid` | `demand_id`, `parent_comment_id`, `author_employee_id`, `body`, `display_anonymously`, `hidden_at` | IDX `ai_demand_comments_demand_idx`（0006） |
| `ai_demand_likes` | PK `(demand_id, employee_id)` | `created_at` | — |
| `ai_demand_comment_likes` | PK `(comment_id, employee_id)` | — | FK cascade（0014） |
| `ai_demand_reports` | `report_id uuid` | `demand_id`, `comment_id`, `reporter_employee_id`, `status` | IDX `ai_demand_reports_status_idx`（0006） |
| `ai_demand_progress_updates` | `progress_id uuid` | `demand_id`, `author_employee_id`, `status`, `title`, `body` | — |
| `ai_demand_pilots` | `pilot_id uuid` | `demand_id`, `application_id`, `name`, `starts_at`, `ends_at`, `status planned\|running\|completed\|cancelled` | — |
| `ai_demand_applications` | （复合） | `demand_id`, `application_id`, `role candidate\|pilot\|solution`, `is_primary`, `linked_by_employee_id` | — |
| `ai_demand_audit_events` | `audit_event_id uuid` | `demand_id`, `actor_employee_id`, `event_type`, `details jsonb` | IDX `ai_demand_audit_events_type_created_idx`（0045） |
| `ai_demand_claim_proposals` | `proposal_id uuid` | `demand_id`, `proposer_employee_id`, `owner_employee_id`, `collaborator_employee_ids text[]`, `approach`, `status proposed\|selected\|rejected\|withdrawn` | IDX `ai_demand_claim_proposals_demand_idx`（0036） |
| `ai_demand_attachments` | `attachment_id uuid` | `demand_id`, `storage_key`, `sha256`, `uploaded_by_employee_id` | IDX `ai_demand_attachments_demand_idx`（0036） |

## 6. 通知与审计（0005 / 0020 / 0027 / 0029 / 0044）

| 表 | 主键 | 关键列 | 约束/索引 |
|---|---|---|---|
| `notifications` | `notification_id uuid` | `recipient_employee_id` FK, `event_type`, `aggregate_id`, `idempotency_key` UQ, `message`, `payload jsonb`, `read_at`, `delivery_status pending\|sent\|retry\|failed`, `delivery_attempts`, `next_attempt_at` | IDX `notifications_recipient_unread_idx`(recipient_employee_id, read_at, created_at)（0005） |
| `security_audit_events` | `audit_event_id uuid` | `trace_id`, `module`, `action`, `actor_employee_id`, `subject`, `result`, `risk`, `ip_address`, `user_agent`, `details jsonb` | IDX `security_audit_events_created_idx` / `_module_idx` / `_actor_idx` / `_trace_idx`（0020） |
| `security_audit_export_jobs` | `export_job_id uuid` | `requested_by_employee_id`, `filter_snapshot jsonb`, `status`, `result_storage_key`, `expires_at` | — |

## 7. 分析（0008 / 0009 / 0010 / 0011 / 0032）

| 表 | 主键 | 关键列 | 约束/索引 |
|---|---|---|---|
| `analytics_behavior_events` | `event_id uuid` | `event_name`, `aggregate_type`, `aggregate_id`, `actor_employee_id`, `audience_department_id`, `audience_employee_id`, `metadata jsonb`, `idempotency_key`, `occurred_at`, `expires_at` | IDX `analytics_behavior_events_expiry_idx`(expires_at)；IDX `_aggregate_idx`(aggregate_type, aggregate_id)（0008） |
| `analytics_daily_aggregates` | PK `(metric_key, metric_version, day, audience_scope_key)` | `value numeric`, `source_event_count`, `computed_at` | — |
| `analytics_metric_definitions` | PK `(metric_key, version)` | `label`, `source_event_names text[]`, `formula`, `required_permission`, `is_active` | — |
| `analytics_audit_events` | `audit_event_id uuid` | `actor_employee_id`, `action`, `aggregate_type`, `aggregate_id`, `details jsonb` | — |
| `analytics_export_jobs` | `export_id` | `requested_by_employee_id`, `target`, `from_date`, `to_date`, `status queued\|running\|completed\|failed` | IDX `analytics_export_jobs_requested_idx`（0009） |

## 8. Portal（0053 / 0054）

| 表 | 主键 | 关键列 | 约束/索引 |
|---|---|---|---|
| `portal_skills` | `skill_id uuid` | `owner_employee_id`, `skill_slug`, `name`, `status`, `current_version_id` | IDX `portal_skills_status_updated_idx`(status, updated_at desc) |
| `portal_skill_versions` | `skill_version_id uuid` | `skill_id` FK, `version`, `changelog`, `scan_status` | — |
| `portal_skill_files` | `skill_file_id uuid` | `skill_version_id` FK, `name`, `storage_key`, `sha256`, `scan_status` | — |
| `portal_plugins` | `plugin_id uuid` | 同 skills 结构 | IDX `portal_plugins_status_updated_idx` |
| `portal_plugin_versions` | `plugin_version_id uuid` | — | — |
| `portal_mcps` | `mcp_id uuid` | 同 skills 结构 | IDX `portal_mcps_status_updated_idx` |
| `portal_mcp_versions` | `mcp_version_id uuid` | — | — |
| `portal_skill_packages` | `skill_package_id uuid` | `owner_employee_id`, `package_slug`, `name`, `status` | — |
| `portal_skill_package_items` | （复合） | `skill_package_id`, `skill_id`, `sort_order` | Trigger `portal_validate_skill_package_item` 要求 skill 已 published（0053） |
| `portal_app_hunt_periods` | `period_id uuid` | `name`, `starts_at`, `ends_at`, `status scheduled\|active\|closed` | CK `ends_at > starts_at` |
| `portal_app_hunt_entries` | `entry_id uuid` | `period_id` FK cascade, `application_id` FK, `nominated_by_employee_id` FK | UQ `(period_id, application_id)` |
| `portal_app_hunt_votes` | `vote_id uuid` | `period_id`, `entry_id`, `employee_id`, `active bool` | UQ `(period_id, entry_id, employee_id)`；UQ partial `portal_app_hunt_votes_period_employee_active_uq` on (period_id, employee_id) where active=true（0054） |
| `portal_department_profiles` | `department_id` FK cascade | `description`, `cover_storage_key`, `metadata jsonb` | — |
| `portal_favorites` | `favorite_id uuid` | `employee_id`, `resource_type app\|skill\|plugin\|mcp`, `resource_id` | UQ `(employee_id, resource_type, resource_id)`；IDX `portal_favorites_employee_created_idx` |
| `portal_resource_comments` | `comment_id uuid` | `resource_type skill\|plugin\|mcp`, `resource_id`, `parent_comment_id`, `author_employee_id`, `body`, `hidden_at` | Trigger 限制两级回复（0053）；IDX `_resource_idx` / `_author_idx` / partial `_parent_idx` |
| `portal_content_pages` | `page_key varchar(80)` | `title`, `body_markdown`, `summary`, `status draft\|published\|archived` | — |
| `portal_curations` | `curation_id uuid` | `slot_key`, `resource_type`, `resource_id`, `sort_order`, `enabled`, `metadata jsonb` | UQ `(slot_key, resource_type, resource_id)` |

## 9. LLM 网关（0056）

| 表 | 主键 | 关键列 | 约束/索引 |
|---|---|---|---|
| `llm_api_keys` | `key_id uuid` | `employee_id` FK, `name`, `key_prefix`, `key_hash varchar(64)`, `status active\|disabled\|revoked`, `rpm_limit`, `tpm_limit`, `daily_token_limit bigint`, `expires_at`, `last_used_at`, `rotated_from_key_id` | UQ `key_hash`；UQ partial `(employee_id, name)` where status<>'revoked'；IDX `llm_api_keys_employee_status_idx`(employee_id, status, created_at desc) |
| `llm_api_call_logs` | `call_id uuid` | `key_id` FK, `employee_id`, `endpoint`, `model`, `stream`, `prompt/completion/total_tokens`, `duration_ms`, `status_code`, `error_code`, `usage_estimated`, `trace_id`, `requested_at` | IDX `_employee_requested_idx`(employee_id, requested_at desc)；IDX `_key_requested_idx`(key_id, requested_at desc)；IDX `_requested_at_idx` |
| `llm_usage_daily` | PK `(usage_date, employee_id, key_id, model)` | `calls bigint`, `error_calls`, `prompt_tokens`, `completion_tokens`, `total_tokens` | 无外键（Key 撤销后历史用量仍可读） |

## 统计

- 总表数：**83**
- 唯一约束/主键：~50 个
- 显式索引：~55 个（含 GIN / partial unique）
- 外键：绝大多数业务表都有，仅 `llm_usage_daily` 与 `outbox_events` 无外键（事实表/日志表，有意为之）
- 敏感字段哈希存储：`employees.password_hash`、`password_reset_challenges.token_hash`、`login_challenges.nonce_hash`、`dingtalk_sso_transactions.*_hash`、`request_replay_nonces.nonce_hash`、`llm_api_keys.key_hash`
