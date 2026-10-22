# 核心实体关系（V1）

```text
sys_user（官方 RuoYi）──< customer_identity_review
    │
    ├──< customer_contact
    ├──< customer_address
    ├──1 customer_wallet ──< finance_ledger_entry
    └──< order_header ──< order_item
                         ├──< order_amount_snapshot
                         ├──< payment_record ──< refund_record
                         ├──< fulfillment_task
                         └──< after_sale_case

vehicle_brand ──< vehicle_model ──< vehicle
store ──< vehicle_store_binding
vehicle ──< vehicle_availability_lock
product ──< product_price_version
product ──< order_item

hosting_application ──< hosting_vehicle_binding ──< hosting_income_ledger
crowdfunding_project ──< crowdfunding_share ──< crowdfunding_holding
content_post ──< content_comment / content_report / content_review
```

V1 先建立平台、客户、车辆、产品、订单、支付、任务、账本和审计的最小骨架；托管、众筹、内容和售后表在下一版迁移中追加，但实体关系和状态机现在先锁定。
