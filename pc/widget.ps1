# Opcional. Widget na área de trabalho: liga o Remoto sem janela, mostra se está ativo e quem está conectado,
# e notifica quando alguém entra. Instale com: npm.cmd run widget
#   -Prova <pasta>   desenha cada estado num PNG e sai, sem ligar nada
param([string]$Prova = '')
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
$cfg = Get-Content (Join-Path $raiz 'config.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$porta = if ($cfg.porta) { [int]$cfg.porta } else { 4853 }
$painel = "http://localhost:$porta"
$dados = Join-Path $env:LOCALAPPDATA 'Remoto'
$nome = if ($cfg.nome) { "$($cfg.nome)" } else { 'Remoto' }
$cor = if ($cfg.cor -match '^#[0-9a-fA-F]{6}$') { $cfg.cor } else { '#72ba91' }
$ondeFica = Join-Path $dados 'widget.json'
$APPID = 'Remoto.Widget'

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Xaml, System.Net.Http

if (-not $Prova) {
  # Um widget só. Abrir de novo pede ao que já existe para ligar o Remoto.
  $sinal = New-Object Threading.EventWaitHandle($false, 'AutoReset', 'Remoto.Widget.Ligar')
  $primeiro = $false
  $trava = New-Object Threading.Mutex($true, 'Remoto.Widget.Trava', [ref]$primeiro)
  if (-not $primeiro) { [void]$sinal.Set(); exit }
}

[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="Widget do Remoto" Width="264" Height="72" WindowStyle="None" ResizeMode="NoResize" AllowsTransparency="True"
        Background="Transparent" ShowInTaskbar="False" ShowActivated="False" WindowStartupLocation="Manual"
        FontFamily="Manrope, Segoe UI Variable Text, Segoe UI" UseLayoutRounding="True" TextOptions.TextFormattingMode="Display">
  <Border x:Name="Cartao" CornerRadius="14" BorderThickness="1" Background="#F21F1F1F" BorderBrush="#3C3C3C" Cursor="Hand">
    <Grid Margin="16,0,14,0">
      <Grid.ColumnDefinitions><ColumnDefinition Width="24"/><ColumnDefinition Width="*"/></Grid.ColumnDefinitions>
      <Grid Width="16" Height="16" HorizontalAlignment="Left">
        <Ellipse x:Name="Halo" Opacity="0.25"/>
        <Ellipse x:Name="Ponto" Width="8" Height="8"/>
      </Grid>
      <StackPanel Grid.Column="1" VerticalAlignment="Center" Margin="4,0,0,1">
        <TextBlock x:Name="Titulo" FontSize="14" FontWeight="SemiBold" Foreground="#F1F2EF" TextTrimming="CharacterEllipsis"/>
        <TextBlock x:Name="Texto" FontSize="12" Foreground="#9D9D9D" Margin="0,2,0,0" TextTrimming="CharacterEllipsis"/>
      </StackPanel>
    </Grid>
  </Border>
</Window>
'@
$janela = [Windows.Markup.XamlReader]::Load((New-Object Xml.XmlNodeReader $xaml))
$el = @{}
foreach ($n in 'Cartao', 'Halo', 'Ponto', 'Titulo', 'Texto') { $el[$n] = $janela.FindName($n) }
$pincel = New-Object Windows.Media.BrushConverter
$CORES = @{ dentro = $cor; calmo = $cor; aviso = '#E8A93C'; parado = '#7A7A7A' }
# Um tom do cinza do cartão com um pouco da cor da pessoa.
function Get-Tom($base, $quanto) {
  $p = 1, 3, 5 | ForEach-Object { [int][Math]::Round([Convert]::ToInt32($base.Substring($_, 2), 16) * (1 - $quanto) + [Convert]::ToInt32($cor.Substring($_, 2), 16) * $quanto) }
  '{0:X2}{1:X2}{2:X2}' -f $p[0], $p[1], $p[2]
}
$FUNDO_DENTRO = "#F2$(Get-Tom '#1F1F1F' 0.14)"; $TEXTO_DENTRO = "#$(Get-Tom '#FFFFFF' 0.35)"

function Show-Estado($e) {
  $tinta = $pincel.ConvertFromString($CORES[$e.cor])
  $el.Halo.Fill = $tinta; $el.Ponto.Fill = $tinta
  $el.Titulo.Text = $e.titulo; $el.Texto.Text = $e.texto
  $dentro = $e.cor -eq 'dentro'
  $el.Cartao.Background = $pincel.ConvertFromString($(if ($dentro) { $FUNDO_DENTRO } else { '#F21F1F1F' }))
  $el.Cartao.BorderBrush = $pincel.ConvertFromString($(if ($dentro) { $cor } else { '#3C3C3C' }))
  $el.Texto.Foreground = $pincel.ConvertFromString($(if ($dentro) { $TEXTO_DENTRO } else { '#9D9D9D' }))
}

# O que o servidor respondeu vira o que aparece no cartão.
function Get-Estado($r) {
  $gente = @($r.conectados)
  if ($gente.Count) {
    $um = $gente[0]
    $hora = [DateTimeOffset]::FromUnixTimeMilliseconds([long]$um.desde).LocalDateTime.ToString('HH:mm')
    $por = if ($um.tipo -eq 'link') { 'Pelo link' } else { 'Pela rede de casa' }
    $titulo = if ($gente.Count -gt 1) { "$($gente.Count) aparelhos conectados" } else { "$($um.nome) conectado" }
    return @{ cor = 'dentro'; titulo = $titulo; texto = "$por, desde $hora" }
  }
  if ($r.semChave) { return @{ cor = 'aviso'; titulo = 'Falta a chave de API'; texto = 'Veja o passo 2 do README' } }
  if ($r.link -and $null -ne $r.conexoes -and [int]$r.conexoes -eq 0) {
    return @{ cor = 'aviso'; titulo = "$nome sem link"; texto = 'Reconectando à internet' }
  }
  $texto = if ([int]$r.trabalhando) { 'Claude trabalhando, ninguém na tela' } else { 'Ninguém conectado' }
  return @{ cor = 'calmo'; titulo = "$nome ativo"; texto = $texto }
}
$LIGANDO = @{ cor = 'parado'; titulo = "Ligando $nome"; texto = 'Um instante' }
$DESLIGADO = @{ cor = 'parado'; titulo = "$nome desligado"; texto = 'Clique para ligar' }

if ($Prova) {
  $t = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
  $casos = [ordered]@{
    ativo = Get-Estado ([pscustomobject]@{ link = $true; conexoes = 4; conectados = @(); trabalhando = 0 })
    trabalhando = Get-Estado ([pscustomobject]@{ link = $true; conexoes = 4; conectados = @(); trabalhando = 1 })
    conectado = Get-Estado ([pscustomobject]@{ link = $true; conexoes = 4; trabalhando = 0; conectados = @([pscustomobject]@{ nome = 'iPhone'; tipo = 'link'; desde = $t }) })
    nomelongo = Get-Estado ([pscustomobject]@{ link = $true; conexoes = 4; trabalhando = 0; conectados = @([pscustomobject]@{ nome = 'iPhone 17 Pro Max do escritório'; tipo = 'rede'; desde = $t }) })
    semchave = Get-Estado ([pscustomobject]@{ semChave = $true; link = $false; conectados = @() })
    semlink = Get-Estado ([pscustomobject]@{ link = $true; conexoes = 0; conectados = @(); trabalhando = 0 })
    ligando = $LIGANDO; desligado = $DESLIGADO
  }
  $folha = New-Object Windows.Controls.StackPanel
  $c = $el.Cartao; $janela.Content = $null; $c.Width = 264; $c.Height = 72
  [Windows.Documents.TextElement]::SetFontFamily($c, $janela.FontFamily)
  foreach ($k in $casos.Keys) {
    Show-Estado $casos[$k]
    $c.Measure((New-Object Windows.Size 264, 72)); $c.Arrange((New-Object Windows.Rect 0, 0, 264, 72)); $c.UpdateLayout()
    $img = New-Object Windows.Media.Imaging.RenderTargetBitmap 528, 144, 192, 192, ([Windows.Media.PixelFormats]::Pbgra32)
    $img.Render($c)
    $png = New-Object Windows.Media.Imaging.PngBitmapEncoder
    $png.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($img))
    $f = [IO.File]::Create((Join-Path $Prova "$k.png")); $png.Save($f); $f.Close()
  }
  exit
}

Add-Type -Namespace Kalango -Name Win -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr d, int x, int y, int w, int a, uint f);
[DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
[DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int i, int v);
[DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
'@

function Write-Registro($t) {
  try { Add-Content (Join-Path $dados 'remoto.log') "[$(Get-Date -Format 'dd/MM/yyyy, HH:mm:ss')] Widget: $t" -Encoding UTF8 } catch { }
}

function Send-Aviso($titulo, $texto) {
  try {
    [void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
    [void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime]
    # O nome vem do aparelho: escapa antes de virar XML.
    $a = [Security.SecurityElement]::Escape($titulo); $b = [Security.SecurityElement]::Escape($texto)
    $x = New-Object Windows.Data.Xml.Dom.XmlDocument
    $x.LoadXml("<toast activationType=`"protocol`" launch=`"$painel`"><visual><binding template=`"ToastGeneric`"><text>$a</text><text>$b</text></binding></visual></toast>")
    [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($APPID).Show((New-Object Windows.UI.Notifications.ToastNotification $x))
  } catch { Write-Registro "a notificação falhou: $($_.Exception.Message)" }
}

$http = New-Object Net.Http.HttpClient
$http.Timeout = [TimeSpan]::FromSeconds(4)
# querLigado: false só quando alguém desligou. visto: horário da última novidade já mostrada.
$s = @{ pedido = $null; node = $null; querLigado = $true; espera = 0; proxima = [DateTime]::MinValue; ligadoEm = [DateTime]::MinValue; respondeu = $false; visto = [DateTimeOffset]::Now.ToUnixTimeMilliseconds(); foi = $false }

function Start-Remoto {
  $s.querLigado = $true; $s.respondeu = $false; $s.ligadoEm = Get-Date
  Show-Estado $LIGANDO
  try {
    # A chave pode ter sido criada depois que o widget abriu.
    $env:REMOTO_CHAVE_API = [Environment]::GetEnvironmentVariable('REMOTO_CHAVE_API', 'User')
    $node = (Get-Command node.exe).Source
    $s.node = Start-Process $node -ArgumentList 'servidor\index.js' -WorkingDirectory $raiz -WindowStyle Hidden -PassThru
    [void]$s.node.Handle # sem isto o código de saída não fica disponível depois
  } catch { Write-Registro "não consegui ligar: $($_.Exception.Message)" }
}

function Stop-Remoto {
  $s.querLigado = $false
  try {
    $p = New-Object Net.Http.HttpRequestMessage 'POST', "$painel/api/pc/desligar"
    $p.Headers.Add('Origin', $painel)
    $p.Content = New-Object Net.Http.StringContent '{}', ([Text.Encoding]::UTF8), 'application/json'
    [void]$http.SendAsync($p)
  } catch { Write-Registro "não consegui desligar: $($_.Exception.Message)" }
}

function Update-Tudo {
  if ($sinal.WaitOne(0) -and -not $s.respondeu) { $s.espera = 0; $s.proxima = [DateTime]::MinValue; $s.querLigado = $true; $s.foi = $false }
  $t = $s.pedido
  if ($t -and -not $t.IsCompleted) { return }
  $s.pedido = $null
  if ($t) {
    if ($t.Status -eq 'RanToCompletion') {
      $r = $t.Result | ConvertFrom-Json
      # Remoto que já estava ligado quando o widget abriu: acompanha do mesmo jeito.
      if (-not $s.node -or $s.node.HasExited) { try { $x = Get-Process -Id ([int]$r.processo); [void]$x.Handle; $s.node = $x } catch { } }
      $s.respondeu = $true; $s.foi = $true; $s.espera = 0; $s.querLigado = $true
      Show-Estado (Get-Estado $r)
      foreach ($n in @($r.novidades)) { if ($n -and [long]$n.t -gt $s.visto) { $s.visto = [long]$n.t; Send-Aviso $n.titulo $n.texto } }
    } else {
      $caiu = $s.respondeu; $s.respondeu = $false
      $vivo = $s.node -and -not $s.node.HasExited
      # A marca é do botão de desligar, no PC ou no celular. Parou sem ela, foi queda: liga de novo.
      if ($caiu) { $s.querLigado = -not (Test-Path (Join-Path $dados 'desligado')) }
      if (-not $s.querLigado) {
        Show-Estado $DESLIGADO
        if ($caiu) { Send-Aviso "$nome desligado" 'O acesso pelo celular está fechado.' }
        $s.node = $null
      } elseif ($vivo -and ((Get-Date) - $s.ligadoEm).TotalSeconds -lt 30) { Show-Estado $LIGANDO }
      elseif ($vivo) { Show-Estado @{ cor = 'aviso'; titulo = "$nome sem resposta"; texto = 'Esperando ele voltar' } }
      elseif ((Get-Date) -ge $s.proxima) {
        if ($s.foi) { Write-Registro "o Remoto parou sozinho. Ligando de novo." }
        $s.espera = [Math]::Min([Math]::Max($s.espera * 2, 5), 60)
        $s.proxima = (Get-Date).AddSeconds($s.espera)
        Start-Remoto
      }
    }
  }
  $s.pedido = $http.GetStringAsync("$painel/api/pc/presenca")
}

# ── Lugar na tela: fica no fundo, junto dos ícones, e não some no "mostrar área de trabalho" ──
function Set-Lugar {
  $a = [Windows.SystemParameters]::WorkArea
  $x = $a.Right - $janela.Width - 16; $y = $a.Top + 44
  if (Test-Path $ondeFica) { try { $l = Get-Content $ondeFica -Raw | ConvertFrom-Json; $x = [double]$l.x; $y = [double]$l.y } catch { } }
  $v = [Windows.SystemParameters]
  $x = [Math]::Max($v::VirtualScreenLeft, [Math]::Min($x, $v::VirtualScreenLeft + $v::VirtualScreenWidth - $janela.Width))
  $y = [Math]::Max($v::VirtualScreenTop, [Math]::Min($y, $v::VirtualScreenTop + $v::VirtualScreenHeight - $janela.Height))
  $janela.Left = $x; $janela.Top = $y
}
$ajuda = New-Object Windows.Interop.WindowInteropHelper $janela
$ajuda.Owner = [Kalango.Win]::FindWindow('Progman', [NullString]::Value)
$janela.Add_SourceInitialized({
  $h = $ajuda.Handle
  # 0x80 fora do Alt+Tab, 0x08000000 não rouba o foco
  [void][Kalango.Win]::SetWindowLong($h, -20, ([Kalango.Win]::GetWindowLong($h, -20) -bor 0x80 -bor 0x08000000))
  [void][Kalango.Win]::SetWindowPos($h, [IntPtr]1, 0, 0, 0, 0, 0x13)
})
Set-Lugar
[Microsoft.Win32.SystemEvents]::add_DisplaySettingsChanged({ $janela.Dispatcher.Invoke([Action] { Set-Lugar }) })

$janela.Add_MouseLeftButtonDown({
  $x = $janela.Left; $y = $janela.Top
  $janela.DragMove()
  if ([Math]::Abs($janela.Left - $x) + [Math]::Abs($janela.Top - $y) -gt 3) {
    @{ x = $janela.Left; y = $janela.Top } | ConvertTo-Json | Set-Content $ondeFica -Encoding ASCII
  } elseif ($s.respondeu) { Start-Process $painel }
  elseif (-not $s.querLigado) { $s.espera = 0; Start-Remoto }
})

$menu = New-Object Windows.Controls.ContextMenu
function Add-Item($texto, $acao) {
  $i = New-Object Windows.Controls.MenuItem; $i.Header = $texto; $i.Add_Click($acao); [void]$menu.Items.Add($i); $i
}
$iPainel = Add-Item 'Abrir o painel (parear ou remover celular)' { Start-Process $painel }
$iLigar = Add-Item 'Ligar o acesso' { $s.espera = 0; Start-Remoto }
$iDesligar = Add-Item 'Desligar o acesso' { Stop-Remoto }
[void]$menu.Items.Add((New-Object Windows.Controls.Separator))
[void](Add-Item 'Ver o registro' { Start-Process notepad.exe (Join-Path $dados 'remoto.log') })
$menu.Add_Opened({ $iPainel.IsEnabled = $s.respondeu; $iDesligar.IsEnabled = $s.respondeu; $iLigar.IsEnabled = -not $s.respondeu -and -not $s.querLigado })
$el.Cartao.ContextMenu = $menu

$relogio = New-Object Windows.Threading.DispatcherTimer
$relogio.Interval = [TimeSpan]::FromSeconds(2)
$relogio.Add_Tick({
  try { Update-Tudo } catch { $s.pedido = $null; Write-Registro $_.Exception.Message }
  # O Explorer reiniciou e levou a janela junto: abre outro widget e sai. O Remoto continua ligado.
  if (-not [Kalango.Win]::IsWindow($ajuda.Handle)) {
    $trava.ReleaseMutex(); $trava.Dispose()
    Start-Process conhost.exe "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -File `"$PSCommandPath`""
    [Windows.Threading.Dispatcher]::CurrentDispatcher.InvokeShutdown()
  }
})
Show-Estado $LIGANDO
$janela.Show()
$relogio.Start()
[Windows.Threading.Dispatcher]::Run()
