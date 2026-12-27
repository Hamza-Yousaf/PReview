async function saveAll(users: string[], save: (user: string) => Promise<void>) {
  // ruleid: foreach-async
  users.forEach(async (user) => {
    await save(user);
  });

  // ruleid: foreach-async
  users.forEach(async (user) => await save(user));

  // ruleid: foreach-async
  users.forEach(async function (user) {
    await save(user);
  });

  // ok: foreach-async
  users.forEach((user) => console.log(user));

  for (const user of users) {
    // ok: foreach-async
    await save(user);
  }
}
