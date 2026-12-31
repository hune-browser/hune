// SPDX-License-Identifier: MPL-2.0
//
// hune-files.txt, the list of what a Linux package ships: every file, folder
// and link, one relative path per line. The update replaces the whole install
// folder, so it refuses one that holds anything this list does not
// (UNIX_INSTALL_SCRIPT): a user's file is never moved or deleted. macOS needs
// no list: the bundle's signature covers it.
//
// Written last, once every file is in the folder: what adds one afterwards
// (the tarball's `hune` command, install.sh) calls it again.

export const FILE_LIST = "hune-files.txt";

export function writeFileList(dir: string): void {
  const names = [FILE_LIST];
  const walk = (rel: string) => {
    for (const entry of Deno.readDirSync(rel ? `${dir}/${rel}` : dir)) {
      const name = rel ? `${rel}/${entry.name}` : entry.name;
      if (name !== FILE_LIST) names.push(name);
      if (entry.isDirectory) walk(name);
    }
  };
  walk("");
  Deno.writeTextFileSync(`${dir}/${FILE_LIST}`, `${names.sort().join("\n")}\n`);
}
