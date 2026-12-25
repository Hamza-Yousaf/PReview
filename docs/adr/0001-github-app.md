# Use a GitHub App for login

PReview only needs to read from GitHub. OAuth Apps have no read-only scope for private repos, so we use a GitHub App with read-only permissions. The downside is an extra step after login, where the user picks which repos PReview can access. Tokens also expire and need refreshing.
