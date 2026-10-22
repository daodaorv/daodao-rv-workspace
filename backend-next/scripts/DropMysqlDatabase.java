import java.sql.*;
public final class DropMysqlDatabase {
  public static void main(String[] a) throws Exception {
    if (a.length < 4 || !a[2].matches("daodao_test_run_[a-z0-9]{12,}")) throw new IllegalArgumentException("refuse non-temporary database");
    String url="jdbc:mysql://"+a[0]+":"+a[1]+"/?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
    String password = a.length >= 5 ? a[4] : "";
    try(Connection c=DriverManager.getConnection(url,a[3],password); Statement s=c.createStatement()){s.execute("DROP DATABASE IF EXISTS `"+a[2]+"`");System.out.println("MYSQL_DROP_PASS database="+a[2]);}
  }
}
