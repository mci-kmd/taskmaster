import { describe, expect, it } from 'vitest'
import {
  formatWorkItemReference,
  normalizeThreadWorkItems,
  parseWorkItemReference,
  workItemKey
} from './work-items'

describe('work items', () => {
  it('parses GitHub issues and pull requests', () => {
    expect(parseWorkItemReference(' octo/app#12 ')).toEqual({
      provider: 'github',
      url: 'https://github.com/octo/app/issues/12',
      container: 'octo/app',
      number: 12
    })
    expect(parseWorkItemReference('https://github.com/octo/app/pull/7/files?w=1')).toEqual({
      provider: 'github',
      url: 'https://github.com/octo/app/pull/7',
      container: 'octo/app',
      number: 7
    })
  })

  it('canonicalizes Azure DevOps work item URLs', () => {
    const expected = {
      provider: 'azure-devops',
      url: 'https://dev.azure.com/contoso/My%20Project/_workitems/edit/345',
      container: 'contoso/My Project',
      number: 345
    }
    expect(
      parseWorkItemReference('https://dev.azure.com/contoso/My%20Project/_workitems/edit/345/')
    ).toEqual(expected)
    expect(
      parseWorkItemReference(
        'https://contoso.visualstudio.com/DefaultCollection/My%20Project/_workitems/edit/345'
      )
    ).toEqual(expected)
    expect(formatWorkItemReference(expected)).toBe('contoso/My Project#345')
  })

  it('rejects other references', () => {
    for (const value of [
      '',
      '#12',
      'https://example.com/a/b/_workitems/edit/1',
      'https://github.com/octo/app/issues/0',
      'https://dev.azure.com/contoso/_workitems/edit/1'
    ]) {
      expect(parseWorkItemReference(value)).toBeNull()
    }
  })

  it('normalizes persisted links, dropping invalid entries and duplicates', () => {
    expect(normalizeThreadWorkItems(undefined)).toBeUndefined()
    expect(normalizeThreadWorkItems([{ url: 'nope' }])).toBeUndefined()
    expect(
      normalizeThreadWorkItems([
        { url: 'https://github.com/octo/app/issues/1', title: '  Fix\n it ' },
        { url: 'octo/app#1' },
        null,
        { url: 'https://github.com/octo/app/pull/2', title: '' }
      ])
    ).toEqual([
      {
        provider: 'github',
        url: 'https://github.com/octo/app/issues/1',
        container: 'octo/app',
        number: 1,
        title: 'Fix it'
      },
      {
        provider: 'github',
        url: 'https://github.com/octo/app/pull/2',
        container: 'octo/app',
        number: 2
      }
    ])
  })

  it('deduplicates Azure DevOps work items across project GUIDs, names and org casing', () => {
    const guidUrl =
      'https://dev.azure.com/kmddk/35572292-98f1-4a44-9113-b5d3f7853c09/_workitems/edit/2253327'
    const namedUrl = 'https://dev.azure.com/KMDDK/KMD%20Identity/_workitems/edit/2253327'

    expect(workItemKey(parseWorkItemReference(guidUrl)!)).toBe('azure-devops:kmddk#2253327')
    expect(workItemKey(parseWorkItemReference(namedUrl)!)).toBe('azure-devops:kmddk#2253327')

    // Upgrades project GUID to named project while preserving title.
    expect(
      normalizeThreadWorkItems([
        { url: guidUrl, title: 'Aspire portal startup issues' },
        { url: namedUrl }
      ])
    ).toEqual([
      {
        provider: 'azure-devops',
        url: namedUrl,
        container: 'KMDDK/KMD Identity',
        number: 2253327,
        title: 'Aspire portal startup issues'
      }
    ])

    // Does not downgrade a named project to a GUID, and fills missing title from duplicate.
    expect(
      normalizeThreadWorkItems([
        { url: namedUrl },
        { url: guidUrl, title: 'Aspire portal startup issues' }
      ])
    ).toEqual([
      {
        provider: 'azure-devops',
        url: namedUrl,
        container: 'KMDDK/KMD Identity',
        number: 2253327,
        title: 'Aspire portal startup issues'
      }
    ])

    // Same work item number in a different organization remains separate.
    expect(
      normalizeThreadWorkItems([
        { url: namedUrl },
        { url: 'https://dev.azure.com/other/Project/_workitems/edit/2253327' }
      ])
    ).toHaveLength(2)
  })

  it('deduplicates GitHub work items across casing and issue/PR URLs, preferring PR URLs', () => {
    expect(
      normalizeThreadWorkItems([
        { url: 'Octo/App#12', title: 'Fix bug' },
        { url: 'https://github.com/octo/app/issues/12' },
        { url: 'https://github.com/octo/app/pull/12' }
      ])
    ).toEqual([
      {
        provider: 'github',
        url: 'https://github.com/octo/app/pull/12',
        container: 'octo/app',
        number: 12,
        title: 'Fix bug'
      }
    ])

    // Does not downgrade an existing PR URL back to an issue URL.
    expect(
      normalizeThreadWorkItems([
        { url: 'https://github.com/octo/app/pull/12', title: 'Fix bug' },
        { url: 'OCTO/APP#12' }
      ])
    ).toEqual([
      {
        provider: 'github',
        url: 'https://github.com/octo/app/pull/12',
        container: 'octo/app',
        number: 12,
        title: 'Fix bug'
      }
    ])
  })
})
