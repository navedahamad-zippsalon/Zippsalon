# Feed API contract

Base path: `/api/v1`  
Authentication: `Authorization: Bearer <token>`  
Permissions: `feed.view`, `feed.create`, `feed.edit`, and `feed.delete` are enforced by the backend.

All list responses use this envelope:

```json
{
  "success": true,
  "data": [],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 100,
    "totalPages": 10,
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

## Filter options

`GET /admin/feed/filters`

Returns the currently valid hierarchy of countries, cities, vendors, salons, branches, staff, and statuses. Collections must be scoped by supplied parent filters and are limited to 20 records by default.

| Query parameter | Description |
| --- | --- |
| `countryId` | Country identifier; `country` is accepted for compatibility. |
| `cityId` | City identifier; `city` is accepted for compatibility. |
| `vendorId` | Vendor identifier. |
| `salonId` | Salon identifier. |
| `branchId` | Branch identifier. |
| `search` | Search text for the requested option collection. |
| `page` | Page number, default `1`. |
| `limit` | Page size, default `20`, maximum `100`. |

```json
{
  "success": true,
  "data": {
    "countries": [{ "id": "india", "name": "India" }],
    "cities": [{ "id": "delhi", "name": "Delhi", "countryId": "india" }],
    "vendors": [{ "id": "vendor-1", "name": "Zipp Beauty" }],
    "salons": [{ "id": "salon-1", "name": "Zipp Beauty Studio", "vendorId": "vendor-1", "cityId": "delhi" }],
    "branches": [{ "id": "branch-1", "name": "Main Branch", "salonId": "salon-1" }],
    "staff": [{ "id": "staff-1", "name": "Ravi Kumar", "branchId": "branch-1" }],
    "statuses": [{ "value": "ACTIVE", "label": "Active" }, { "value": "INACTIVE", "label": "Inactive" }]
  }
}
```

The following targeted option endpoints use the same `search`, `page`, and `limit` parameters:

| Endpoint | Required parent scope |
| --- | --- |
| `GET /admin/feed/filters/cities` | `countryId` |
| `GET /admin/feed/filters/vendors` | `cityId` when applicable |
| `GET /admin/feed/filters/salons` | `vendorId` and/or `cityId` |
| `GET /admin/feed/filters/branches` | `salonId` |
| `GET /admin/feed/filters/staff` | `branchId` |

An invalid parent/child combination returns `400 Bad Request`. A vendor scope always comes from the authenticated user, never from a client-supplied `vendorId` alone.

## Admin posts

`GET /admin/feed/posts`

Supports `page`, `limit`, `search`, `countryId`/`country`, `cityId`/`city`, `vendorId`, `salonId`, `branchId`, `staffId`, `status`, `fromDate`/`dateFrom`, and `toDate`/`dateTo`.

`search` is applied server-side to post content, staff name, salon name, and branch name. The default `limit` is `10`; the maximum is `100`.

`PATCH /admin/feed/posts/:id`

```json
{
  "caption": "Weekend Hair Offer",
  "media": [{ "url": "https://example.test/post.jpg", "type": "IMAGE" }],
  "status": "PUBLISHED"
}
```

`DELETE /admin/feed/posts/:id`

## Admin stories

`GET /admin/feed/stories`

Supports exactly the same filters and pagination as admin posts. Stories may additionally return `expiresAt`; `EXPIRED` is a valid status only when supported by the backend story model.

`PATCH /admin/feed/stories/:id`

```json
{
  "caption": "New look",
  "media": [{ "url": "https://example.test/story.jpg", "type": "IMAGE" }]
}
```

`DELETE /admin/feed/stories/:id`

## Existing feed endpoints

These remain available and must preserve their existing ownership rules:

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/feed/posts` | Scoped feed post list. |
| `POST` | `/feed/posts` | Create a post. |
| `GET` | `/feed/posts/:id` | Read a post. |
| `PUT` | `/feed/posts/:id` | Update an owned/permitted post. |
| `DELETE` | `/feed/posts/:id` | Delete an owned/permitted post. |
| `GET` | `/feed/stories` | Scoped story list. |
| `POST` | `/feed/stories` | Create a story. |
| `GET` | `/feed/stories/:id` | Read a story. |
| `PUT` | `/feed/stories/:id` | Update an owned/permitted story. |
| `DELETE` | `/feed/stories/:id` | Delete an owned/permitted story. |
| `POST` | `/feed/media/upload` | Upload feed media. |

`401` is handled by the existing authentication middleware. `403` means the caller lacks the required permission and must not be retried automatically.
