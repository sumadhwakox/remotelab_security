# Remote Lab Assistance System

### A Secure MERN-Based Platform for Remote Programming Laboratories

A web-based platform designed to simplify remote programming laboratory sessions by connecting students, instructors, and administrators in one place.

The system brings together lab scheduling, student assistance, communication, attendance tracking, assignment submission, screen monitoring, and administrative management.

---

## Overview

The Remote Lab Assistance System provides a centralized environment for conducting and managing practical programming sessions remotely.

Instead of using separate platforms for attendance, communication, assignments, and student assistance, the application provides dedicated dashboards and workflows for different user roles.

## Key Features

### Student Module
- Secure student registration and login.
- View assigned laboratory sessions.
- Request regular or emergency assistance.
- Communicate through session-based chat.
- Upload practical assignments.
- View attendance records.
- Share screens with permission.

### Instructor Module
- Create and schedule laboratory sessions.
- Add students to laboratory sessions.
- Monitor student activity and authorized screen-sharing.
- Respond to student help requests.
- Communicate with students through session chat.
- Manage attendance and assignment submissions.

### Administrator Module
- Manage user accounts.
- Review laboratory session activity.
- Publish circulars and announcements.
- Access administrative security monitoring.

### Security Features
- JWT access and refresh token authentication.
- Secure HttpOnly refresh-token cookies.
- CSRF protection.
- Role-Based Access Control (RBAC).
- Login rate limiting and temporary account lockout.
- Device and session management.
- Socket.IO authentication and room authorization.
- Private assignment and screenshot storage.
- File type, size, and signature validation.
- Security audit logs and an Admin Security Center.
- Helmet security headers and NoSQL input protection.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React.js, JavaScript, HTML5, CSS3 |
| Frontend Tooling | Vite |
| Backend | Node.js, Express.js |
| Database | MongoDB, Mongoose |
| Real-Time Communication | Socket.IO |
| Authentication | JWT, HttpOnly Cookies |
| Security | Helmet, CSRF Protection, RBAC |
| API Communication | REST APIs |
| Package Management | npm |

---

## Project Architecture

```text
Remote Lab Assistance System
│
├── Remote-lab
│   │
│   ├── client
│   │   ├── src
│   │   │   ├── components
│   │   │   ├── pages
│   │   │   └── utils
│   │   ├── public
│   │   └── package.json
│   │
│   ├── server
│   │   ├── src
│   │   │   ├── config
│   │   │   ├── middleware
│   │   │   ├── models
│   │   │   ├── routes
│   │   │   └── utils
│   │   ├── scripts
│   │   ├── test
│   │   └── package.json
│   │
│   ├── SECURITY-IMPLEMENTATION.md
│   ├── SECURITY-TEST-PLAN.md
│   └── README.md
│
└── README.md
```

---

## Installation and Setup

### Prerequisites

- Node.js 22 LTS or later compatible version.
- npm.
- MongoDB installed locally
