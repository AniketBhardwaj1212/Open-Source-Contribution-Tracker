# Contributing Guidelines

Welcome to the project! We are excited to participate in **Winter of Code Social (WoCS)** and appreciate all community contributions.

---

## 🌟 Winter of Code Social (WoCS) Guidelines

If you are participating as a contributor in Winter of Code Social:
1. **Find an Issue**: Look for open issues with labels such as `wocs`, `good first issue`, `level 1`, `level 2`, or `level 3`.
2. **Claiming an Issue**:
   - To get assigned, comment `/assign` directly on the issue.
   - Wait until our automation bot assigns you and leaves a confirmation comment before starting work.
   - Only one issue should be claimed at a time per contributor.
3. **Completion Timeframe**:
   - Once assigned, you have **3 days** to submit a pull request.
   - If no update or PR is provided within 3 days, the issue may be unassigned and reassigned to another contributor.
4. **Linking Your PR**:
   - Mention the issue number in your pull request description (e.g., `Closes #123` or `Fixes #123`).
   - Our automated GitHub workflow will assign the PR to you and copy relevant labels from the issue.

---

## 🚀 Getting Started

### Prerequisites
- Node.js (v18 or higher recommended)
- Git & GitHub account
- PostgreSQL & Redis (or Docker Compose)

### Local Development Setup

1. **Fork and Clone**:
   ```bash
   git clone https://github.com/<your-username>/my-project.git
   cd my-project
   ```
2. **Install Dependencies**:
   ```bash
   npm install
   ```
3. **Environment Setup**:
   ```bash
   cp .env.example .env
   ```
4. **Database & Migrations**:
   ```bash
   npx prisma contract emit
   npx prisma db migrate
   ```
5. **Run the Development Server**:
   ```bash
   npm run dev
   ```

---

## 📋 Pull Request Process

1. Create a dedicated branch for your feature or bug fix:
   ```bash
   git checkout -b feature/your-feature-name
   ```
2. Ensure linting and tests pass:
   ```bash
   npm run lint
   npm run typecheck
   npm run test
   ```
3. Commit with clear, descriptive messages:
   ```bash
   git commit -m "feat: add issue claim automation workflow"
   ```
4. Push and open a Pull Request against the `main` branch.
5. In your PR description, always link the issue:
   ```markdown
   Fixes #<issue_number>
   ```

Thank you for contributing and making Winter of Code Social a great experience!
